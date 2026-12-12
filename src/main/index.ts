import { app, globalShortcut, ipcMain, session } from 'electron';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { IPC } from '../shared/ipc';
import { loadSettings } from '../shared/settings';
import { buildSystemPrompt, parseCharacter, type CharacterSheet } from './brain/character';
import { Conversation } from './brain/conversation';
import { TurnRunner } from './brain/turns';
import { registerBrainIpc } from './brain/brain-ipc';
import type { OllamaSettings } from '../shared/types';
import { createOllamaChat, ensureOllama, pingOllama, warmUpModel } from './brain/ollama';
import { createOverlayWindow } from './overlay/overlay-window';
import { createNoticeChannel } from './notice-channel';
import { createHelperClient } from './voice/helper-client';
import { startHelper } from './voice/helper-process';
import { VoiceService } from './voice/voice-service';
import { hotkeyAction, registerVoiceHotkey } from './voice/hotkey';
import { loadSoundLibrary, SOUND_FOLDERS } from './sounds/sound-library';
import { SoundPicker } from './sounds/sound-picker';
import { isAllowedPermission } from './permissions';
import { HotkeyCapture, chooseStartupHotkey, withHotkey } from './voice/hotkey-capture';
import { NOTICE_EARS_WAKING, NOTICE_NO_EARS } from '../shared/notices';

function loadCharacter(path: string): CharacterSheet {
  try {
    return parseCharacter(readFileSync(path, 'utf8'));
  } catch (err) {
    console.error(`[brain] can't load ${path}, using fallback character:`, err);
    return { name: 'Mochi', body: '' };
  }
}

function startOllamaInBackground(cfg: OllamaSettings): void {
  const host = cfg.host;
  void ensureOllama({
    ping: () => pingOllama(host),
    startServe: () => {
      try {
        const child = spawn('ollama', ['serve'], { detached: true, stdio: 'ignore', windowsHide: true });
        child.on('error', (err) => console.error('[ollama] could not start "ollama serve":', err.message));
        child.unref();
      } catch (err) {
        console.error('[ollama] could not start "ollama serve":', err);
      }
    }
  })
    .then(async (ok) => {
      console.log(`[ollama] ensureOllama: ${ok ? 'reachable' : 'NOT reachable'} at ${host}`);
      if (!ok) return;
      // Load the model into memory now so the first reply is not a cold start. Never blocks or throws.
      const t0 = Date.now();
      const res = await warmUpModel(cfg);
      console.log(
        res.ok
          ? `[ollama] warm-up of ${cfg.model} done in ${Date.now() - t0} ms`
          : `[ollama] warm-up of ${cfg.model} ${res.skipped ? 'skipped (no model configured)' : `failed: ${res.error}`}`
      );
    })
    .catch((err) => console.error('[ollama] ensureOllama failed:', err));
}

app.whenReady().then(() => {
  const root = app.getAppPath();
  const settings = loadSettings(join(root, 'config', 'settings.json'));
  const sheet = loadCharacter(join(root, 'config', 'character.md'));
  if (!settings.ollama.model) console.warn('[brain] ollama.model is empty in config/settings.json; chat will fail');

  let muted = false;
  const silent = settings.voice.mode === 'silent'; // no sound at all; hearing still works
  let capture: HotkeyCapture | undefined;
  const win = createOverlayWindow({
    preload: join(__dirname, '../preload/index.js'),
    statePath: join(app.getPath('userData'), 'window-state.json'),
    settings,
    menuItems: () =>
      settings.voice.enabled
        ? [
            ...(silent
              ? []
              : [
                  {
                    label: settings.voice.mode === 'sounds' ? 'Mute sounds' : 'Mute voice',
                    type: 'checkbox' as const,
                    checked: muted,
                    click: () => {
                      muted = !muted;
                      win.webContents.send(IPC.voiceMuted, muted);
                    }
                  }
                ]),
            {
              label: 'Change hotkey…',
              click: () => {
                win.focus();
                setTimeout(() => capture?.start(), 0);
              }
            },
            { type: 'separator' }
          ]
        : []
  });
  // Only the overlay may use the microphone (audio only); every other permission is denied.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) =>
    callback(isAllowedPermission(permission, (details as { mediaTypes?: string[] }).mediaTypes, wc === win.webContents))
  );
  session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === 'media' && wc === win.webContents);
  const conversation = new Conversation({
    chat: createOllamaChat(settings.ollama),
    systemPrompt: () => buildSystemPrompt(sheet, { userName: settings.userName, now: new Date() })
  });
  startOllamaInBackground(settings.ollama);

  const notices = createNoticeChannel((n) => win.webContents.send(IPC.notice, n));
  ipcMain.on(IPC.rendererReady, () => notices.setReady(true));
  win.webContents.on('did-start-loading', () => notices.setReady(false));
  ipcMain.handle(IPC.voiceConfig, () => ({
    enabled: settings.voice.enabled,
    volume: settings.voice.volume,
    silenceMs: settings.voice.silenceMs
  }));

  const helperClient = createHelperClient(`http://127.0.0.1:${settings.voice.port}`);
  const voice = new VoiceService(helperClient, settings.voice);
  let sounds: SoundPicker | undefined;
  if (settings.voice.enabled && settings.voice.mode === 'sounds') {
    const library = loadSoundLibrary(join(root, 'resources', 'sounds'), (line) => console.log(line));
    console.log(`[sounds] loaded: ${SOUND_FOLDERS.map((f) => `${f} ${library.get(f)?.length ?? 0}`).join(', ')}`);
    sounds = new SoundPicker(library);
  }
  registerBrainIpc(
    win,
    (emit) => new TurnRunner({ conversation, voice, sounds, isMuted: () => muted || silent, emit, log: (line) => console.log(line) })
  );
  if (settings.voice.enabled) {
    const register = (acc: string): boolean =>
      registerVoiceHotkey(acc, () => {
        const action = hotkeyAction(voice.status, voice.sttReady);
        if (action === 'listen') win.webContents.send(IPC.voiceHotkey);
        else if (action === 'waking') notices.post(NOTICE_EARS_WAKING);
        else if (action === 'no-ears') notices.post(NOTICE_NO_EARS);
      });
    const startup = chooseStartupHotkey(settings.voice.hotkey, register);
    console.log(
      startup.hotkey ? `[voice] hotkey ${startup.hotkey} registered` : `[voice] hotkey ${settings.voice.hotkey} NOT registered (taken)`
    );
    if (startup.notice) notices.post(startup.notice);
    const settingsPath = join(root, 'config', 'settings.json');
    capture = new HotkeyCapture(
      {
        register,
        unregister: (acc) => globalShortcut.unregister(acc),
        save: (acc) => {
          let raw: string | null = null;
          try {
            raw = readFileSync(settingsPath, 'utf8');
          } catch (err) {
            if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
          }
          const text = withHotkey(raw, acc);
          if (text === null) {
            throw new Error('config/settings.json is not a JSON object, hotkey not saved');
          }
          writeFileSync(settingsPath, text, 'utf8');
          settings.voice.hotkey = acc;
        },
        notify: (n) => notices.post(n),
        setTimer: (ms, cb) => {
          const t = setTimeout(cb, ms);
          return () => clearTimeout(t);
        },
        log: (line) => console.warn(line)
      },
      startup.hotkey
    );
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || !capture?.active) return;
      if (capture.key(input)) event.preventDefault();
    });
    win.on('blur', () => capture?.cancel());
    app.on('will-quit', () => globalShortcut.unregisterAll());
    const helper = startHelper(settings.voice, root, helperClient);
    app.on('will-quit', () => helper.stop());
    void helper.ready.then((h) => {
      voice.setHealth(h);
      console.log(
        h
          ? `[voice] helper: tts ${h.tts.ready ? 'ok' : h.tts.error ?? 'off'}, stt ${h.stt.ready ? `${h.stt.device}/${h.stt.model}` : h.stt.error ?? 'error'}`
          : '[voice] helper: not available'
      );
      const notice = voice.startupNotice();
      if (notice) notices.post(notice);
    });
  }

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'));
  }
});

app.on('window-all-closed', () => app.quit());
