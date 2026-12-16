import { app, globalShortcut, ipcMain, Menu, powerMonitor, session, shell } from 'electron';
import { spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { IPC } from '../shared/ipc';
import { loadSettings } from '../shared/settings';
import { buildSystemPrompt } from './brain/character';
import { CharacterFile } from './brain/character-file';
import { createFileLog, teeConsole } from './file-log';
import { Conversation } from './brain/conversation';
import { TurnRunner } from './brain/turns';
import { registerBrainIpc } from './brain/brain-ipc';
import type { OllamaSettings } from '../shared/types';
import { createOllamaChat, ensureOllama, isModelLoaded, pingOllama, unloadModel, warmUpModel } from './brain/ollama';
import { createOverlayWindow } from './overlay/overlay-window';
import { createNoticeChannel } from './notice-channel';
import { createHelperClient } from './voice/helper-client';
import { startHelper } from './voice/helper-process';
import { VoiceService } from './voice/voice-service';
import { hotkeyAction, registerVoiceHotkey } from './voice/hotkey';
import { loadSoundLibrary, SOUND_FOLDERS } from './sounds/sound-library';
import { SoundPicker } from './sounds/sound-picker';
import { isAllowedPermission } from './permissions';
import { HotkeyCapture, chooseStartupHotkey } from './voice/hotkey-capture';
import { saveSetting } from './settings-file';
import {
  NOTICE_CHARACTER_BROKEN,
  NOTICE_EARS_WAKING,
  NOTICE_MEMORY_BROKEN,
  NOTICE_NO_EARS,
  NOTICE_NO_MODEL,
  NOTICE_SNOOZE_OFF,
  NOTICE_SNOOZE_ON,
  noticeChattiness,
  noticeEarsReady
} from '../shared/notices';
import type { Chattiness, HelperHealth } from '../shared/types';
import { createWin32Probe } from './events/win32';
import { canDeliverReminder, createAssistant } from './assistant';
import { openMemoryStore } from './memory/memory-store';
import { createAppLauncher } from './tools/apps';
import { createKeyPresser } from './tools/media';
import { runNvidiaSmi } from './tools/status';
import { captureScreen } from './tools/screen';
import { createPresenceStore, PresenceTracker } from './events/presence-tracker';
import { Director } from './director/director';
import { loadEventLines, LinePicker } from './events/event-lines';
import { EventSpeaker } from './events/event-speaker';
import { EventLoop, createLoadSampler } from './events/event-loop';
import { watchDownloads } from './events/downloads';
import { QuietMode } from './quiet/quiet-mode';
import { HealthWatcher } from './voice/health-watcher';
import { buildMenu } from './app-menu';
import { createTray } from './tray';

function describeHealth(h: HelperHealth | null): string {
  return h
    ? `[voice] helper: tts ${h.tts.ready ? 'ok' : h.tts.error ?? 'off'}, stt ${h.stt.ready ? `${h.stt.device}/${h.stt.model}` : h.stt.error ?? 'error'}`
    : '[voice] helper: not available';
}

/** `mayWarm` is asked at the moment the warm-up would run (quiet mode may have started meanwhile). */
function startOllamaInBackground(cfg: OllamaSettings, mayWarm: () => boolean, onWarmed?: () => void): void {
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
      if (!mayWarm()) {
        console.log('[ollama] warm-up skipped (quiet mode)');
        return;
      }
      // Load the model into memory now so the first reply is not a cold start. Never blocks or throws.
      const t0 = Date.now();
      const res = await warmUpModel(cfg);
      console.log(
        res.ok
          ? `[ollama] warm-up of ${cfg.model} done in ${Date.now() - t0} ms`
          : `[ollama] warm-up of ${cfg.model} ${res.skipped ? 'skipped (no model configured)' : `failed: ${res.error}`}`
      );
      onWarmed?.();
    })
    .catch((err) => console.error('[ollama] ensureOllama failed:', err));
}

// Two Mochis would share one memory database, one hotkey and one overlay position: the second one quits at once.
// The first one ignores the second-instance event (no handler = nothing happens).
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  console.log('[app] another Mochi is already running, quitting');
  app.quit();
} else {
  // Without a console window (shortcut launch) the log file is the only place to see what happened.
  teeConsole(createFileLog(join(app.getPath('userData'), 'logs')));
}

app.whenReady().then(() => {
  if (!gotLock) return;
  Menu.setApplicationMenu(null);
  const appStartedAt = Date.now(); // reminders due before this came due while the app was off
  const root = app.getAppPath();
  const settings = loadSettings(join(root, 'config', 'settings.json'));
  const noModel = !settings.ollama.model;
  if (noModel) console.warn('[brain] ollama.model is empty in config/settings.json; chat will fail');
  // Config problems are shown in the bubble, but only once the renderer can show them.
  let rendererSeen = false;
  let characterBrokenPending = false;
  const postCharacterBroken = (): void => {
    if (!rendererSeen) {
      characterBrokenPending = true;
      return;
    }
    noticeChannel.post(NOTICE_CHARACTER_BROKEN);
  };
  const characterFile = new CharacterFile(join(root, 'config', 'character.md'), {
    read: (p) => readFileSync(p, 'utf8'),
    mtime: (p) => {
      try {
        return statSync(p).mtimeMs;
      } catch {
        return null;
      }
    },
    onBroken: postCharacterBroken,
    log: (l) => console.error(l)
  });
  characterFile.get(); // detect a broken file at startup

  const settingsPath = join(root, 'config', 'settings.json');
  const log = (line: string): void => console.log(line);
  let muted = false;
  const silent = settings.voice.mode === 'silent'; // no sound at all; hearing still works
  let capture: HotkeyCapture | undefined;
  // Late-bound: the menu, the quiet-mode callbacks and the system prompt are built before the loop exists.
  let loop: EventLoop | undefined;
  let quiet: QuietMode | undefined;
  let notices: ReturnType<typeof createNoticeChannel> | undefined;

  // Every send from a timer, watcher or menu goes through here: the window may already be gone.
  const send = (channel: string, ...args: unknown[]): void => {
    if (win.isDestroyed() || win.webContents.isDestroyed()) return;
    win.webContents.send(channel, ...args);
  };
  const menu = (): Electron.MenuItemConstructorOptions[] =>
    buildMenu(
      {
        quietActive: quiet?.active ?? false,
        quietReason: quiet?.reason ?? 'off',
        snoozed: loop?.snoozed ?? false,
        chattiness: loop?.chattiness ?? settings.events.chattiness,
        voiceEnabled: settings.voice.enabled,
        silent,
        muteLabel: settings.voice.mode === 'sounds' ? 'Mute sounds' : 'Mute voice',
        muted,
        peeking: quiet?.peeking ?? false
      },
      {
        setQuiet: (on) => quiet?.setManual(on, Date.now()),
        snooze: (on) => {
          loop?.snooze(on);
          notices?.post(on ? NOTICE_SNOOZE_ON : NOTICE_SNOOZE_OFF);
        },
        setChattiness: (c: Chattiness) => {
          if (c === (loop?.chattiness ?? settings.events.chattiness)) return;
          loop?.setChattiness(c);
          try {
            saveSetting(settingsPath, 'events', 'chattiness', c);
          } catch (err) {
            console.warn('[events] could not save chattiness:', err instanceof Error ? err.message : err);
          }
          notices?.post(noticeChattiness(c));
        },
        toggleMute: () => {
          muted = !muted;
          send(IPC.voiceMuted, muted);
        },
        changeHotkey: () => {
          if (win.isDestroyed()) return;
          win.focus();
          setTimeout(() => capture?.start(), 0);
        },
        quit: () => app.quit()
      }
    );
  const win = createOverlayWindow({
    preload: join(__dirname, '../preload/index.js'),
    statePath: join(app.getPath('userData'), 'window-state.json'),
    settings,
    menu
  });
  // Only the overlay may use the microphone (audio only); every other permission is denied.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) =>
    callback(isAllowedPermission(permission, (details as { mediaTypes?: string[] }).mediaTypes, wc === win.webContents))
  );
  session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === 'media' && wc === win.webContents);
  // --- Stage 6: tools, memory, reminders ---
  const probe = createWin32Probe(log);
  const store = openMemoryStore(join(app.getPath('userData'), 'memory.sqlite'), log);
  const launcher = createAppLauncher(settings.tools.extraApps, log);
  void launcher.list().catch(() => {}); // warm the Start-menu list so the first "open X" is fast
  // The closures below run long after startup, so they may use the objects created further down.
  const assistant = createAssistant({
    settings,
    store,
    chat: createOllamaChat(settings.ollama),
    probe,
    lastOtherForeground: () => loop?.lastOtherForeground() ?? null,
    launcher,
    keys: createKeyPresser(log),
    open: (url) => shell.openExternal(url),
    capture: captureScreen,
    load: createLoadSampler(),
    nvidiaSmi: runNvidiaSmi,
    // Not runner.busy: it stays true until speech ends, and the exchange is recorded inside the turn.
    canSummarize: () => !(quiet?.active ?? false),
    canDeliver: () =>
      canDeliverReminder({
        busy: runner.busy,
        away: presence.away,
        notificationState: probe?.notificationState() ?? 0,
        quietAuto: (quiet?.active ?? false) && quiet?.reason === 'auto'
      }),
    deliver: (n, r) => {
      quietMode.showForNotice(Date.now());
      noticeChannel.post(n);
      conversation.remember(`Reminder: ${r.text}`, { emotion: n.emotion, text: n.text });
    },
    now: () => Date.now(),
    setTimer: (ms, cb) => {
      const t = setTimeout(cb, ms);
      return () => clearTimeout(t);
    },
    log
  });
  app.on('will-quit', () => {
    assistant.close();
    store.close();
  });
  const conversation = new Conversation({
    chat: createOllamaChat(settings.ollama),
    systemPrompt: () =>
      buildSystemPrompt(characterFile.get(), {
        userName: settings.userName,
        now: new Date(),
        activity: loop?.activity() ?? null,
        ...assistant.keeper.promptMemory(),
        tools: settings.tools.enabled
      }),
    tools: assistant.registry ?? undefined,
    onExchange: (u, a, t) => assistant.keeper.record(u, a, t),
    initialHistory: assistant.keeper.initialHistory(),
    log
  });
  // Quiet mode with no peek: models stay unloaded (startup warm-up and Whisper must not undo the unload).
  const quietHidden = (): boolean => quiet !== undefined && quiet.active && !quiet.peeking;
  // Quiet mode may have started while the warm-up was in flight: the model it loaded must not stay in memory.
  startOllamaInBackground(
    settings.ollama,
    () => !quietHidden(),
    () => {
      if (!quietHidden()) return;
      void unloadModel(settings.ollama).catch(() => false);
      console.log('[quiet] model unloaded after startup warm-up');
    }
  );

  const noticeChannel = createNoticeChannel((n) => send(IPC.notice, n));
  notices = noticeChannel;
  ipcMain.on(IPC.rendererReady, () => noticeChannel.setReady(true));
  win.webContents.on('did-start-loading', () => noticeChannel.setReady(false));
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
  const runner = registerBrainIpc(
    win,
    (emit) => new TurnRunner({ conversation, voice, sounds, isMuted: () => muted || silent, emit, log })
  );

  // --- Stage 5: events, director, quiet mode ---
  const presence = new PresenceTracker({
    longSessionHours: settings.events.longSessionHours,
    store: createPresenceStore(join(app.getPath('userData'), 'presence.json'), log)
  });
  const picker = new LinePicker(loadEventLines(join(root, 'config', 'event-lines.json'), log));
  const speaker = new EventSpeaker({ runner, modelLoaded: () => isModelLoaded(settings.ollama),
    canStart: () => !(quiet?.active ?? false),
    picker,
    log
  });
  // A failure (false) or an error is one log line: no notice, no throw, no retry.
  const background = (what: string, p: Promise<boolean>, hint = ''): void => {
    p.then((ok) => {
      if (!ok) log(`[quiet] ${what} failed${hint}`);
    }).catch((err: unknown) => log(`[quiet] ${what} failed: ${err instanceof Error ? err.message : String(err)}`));
  };
  const loadModels = (): void => {
    void warmUpModel(settings.ollama).then((r) => {
      if (!r.ok && !r.skipped) log(`[quiet] model warm-up failed: ${r.error}`);
    });
    if (settings.voice.enabled) background('whisper load', helperClient.sttLoad(), ' (helper unavailable?)');
  };
  const quietMode = new QuietMode(
    {
      interrupt: () => runner.interrupt(),
      hide: () => {
        send(IPC.quietInterrupt);
        if (!win.isDestroyed()) win.hide();
      },
      show: (peek) => {
        if (win.isDestroyed()) return;
        win.setAlwaysOnTop(true, peek ? 'screen-saver' : 'floating');
        win.showInactive();
        win.moveTop();
      },
      unloadModels: () => {
        background('model unload', unloadModel(settings.ollama));
        if (settings.voice.enabled) background('whisper unload', helperClient.sttUnload(), ' (helper unavailable?)');
      },
      loadModels,
      wake: loadModels,
      ended: (ms) => loop?.quietEnded(ms),
      log
    },
    { autoFullscreen: settings.quiet.autoFullscreen }
  );
  quiet = quietMode;
  let dozing = false;
  const eventLoop = new EventLoop({
    probe,
    idleMs: () => powerMonitor.getSystemIdleTime() * 1000,
    load: createLoadSampler(),
    now: () => Date.now(),
    date: () => new Date(),
    selfPid: process.pid,
    events: settings.events,
    quietSettings: settings.quiet,
    presence,
    director: new Director(),
    speaker,
    quiet: quietMode,
    runner,
    setDozing: (on) => {
      dozing = on;
      send(IPC.doze, on);
    },
    log
  });
  loop = eventLoop;
  // Nothing may be spoken or sent before the renderer has subscribed: start on the first rendererReady
  // (a reload sends it again: only the doze state is re-sent then).
  let loopStarted = false;
  ipcMain.on(IPC.rendererReady, (e) => {
    if (e.sender !== win.webContents) return;
    if (dozing) send(IPC.doze, true);
    if (loopStarted) return;
    loopStarted = true;
    rendererSeen = true;
    if (characterBrokenPending) noticeChannel.post(NOTICE_CHARACTER_BROKEN);
    characterBrokenPending = false;
    if (noModel) noticeChannel.post(NOTICE_NO_MODEL);
    eventLoop.start();
    assistant.scheduler.start(appStartedAt);
    if (!store.persistent) noticeChannel.post(NOTICE_MEMORY_BROKEN); // reminders and memory will not survive a restart
  });
  app.on('will-quit', () => eventLoop.stop());
  // Windows can demote her below a normal window although she is still WS_EX_TOPMOST: re-assert only after detecting it
  // (an unconditional re-top would cover her own context menu). Nothing happens while she is hidden.
  if (probe) {
    let lastRetopLog = 0;
    const retop = setInterval(() => {
      if (win.isDestroyed() || !win.isVisible()) return;
      const hwnd = win.getNativeWindowHandle().readBigUInt64LE(0);
      if (!probe.isBuried(hwnd)) return;
      probe.raiseTopmost(hwnd);
      const t = Date.now();
      if (t - lastRetopLog >= 60_000) {
        lastRetopLog = t;
        log('[overlay] raised back on top');
      }
    }, 1500);
    app.on('will-quit', () => clearInterval(retop));
  }
  // Only her own window may say "I'm free" (the bubble hid and nothing is going on).
  ipcMain.on(IPC.overlayIdle, (e) => {
    if (e.sender !== win.webContents) return;
    quietMode.rendererIdle(Date.now());
  });
  const downloads = watchDownloads(app.getPath('downloads'), (file) => {
      if (!loopStarted) return; // not spoken into a renderer that is not ready yet
      eventLoop.emit({ kind: 'download-done', file });
    },
    log
  );
  app.on('will-quit', () => downloads.close());
  try {
    const tray = createTray(menu);
    app.on('will-quit', () => tray.destroy());
  } catch (err) {
    console.warn('[tray] could not create the tray icon:', err instanceof Error ? err.message : err);
  }
  if (settings.voice.enabled) {
    const register = (acc: string): boolean =>
      registerVoiceHotkey(acc, () => {
        // Order matters: a key press counts as user activity, then quiet mode may show her, then listen.
        loop?.userActive();
        quiet?.hotkey(Date.now());
        const action = hotkeyAction(voice.status, voice.sttReady);
        if (action === 'listen') send(IPC.voiceHotkey);
        else if (action === 'waking') noticeChannel.post(NOTICE_EARS_WAKING);
        else if (action === 'no-ears') noticeChannel.post(NOTICE_NO_EARS);
      });
    const startup = chooseStartupHotkey(settings.voice.hotkey, register);
    console.log(
      startup.hotkey ? `[voice] hotkey ${startup.hotkey} registered` : `[voice] hotkey ${settings.voice.hotkey} NOT registered (taken)`
    );
    if (startup.notice) noticeChannel.post(startup.notice);
    capture = new HotkeyCapture(
      {
        register,
        unregister: (acc) => globalShortcut.unregister(acc),
        save: (acc) => {
          saveSetting(settingsPath, 'voice', 'hotkey', acc);
          settings.voice.hotkey = acc;
        },
        notify: (n) => noticeChannel.post(n),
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
    let shownNoEars = false;
    const health = new HealthWatcher({
      ping: () => helperClient.health(),
      onChange: (h) => {
        const was = voice.sttReady;
        voice.setHealth(h);
        console.log(describeHealth(h));
        // The helper came up while she is hidden: it loads Whisper itself, so unload it again.
        if (!was && voice.sttReady && quietHidden()) background('whisper unload', helperClient.sttUnload(), ' (helper unavailable?)');
        if (!was && voice.sttReady && shownNoEars) {
          shownNoEars = false;
          noticeChannel.post(noticeEarsReady(capture?.current ?? null));
        }
      },
      setTimer: (ms, cb) => {
        const t = setTimeout(cb, ms);
        return () => clearTimeout(t);
      },
      log
    });
    app.on('will-quit', () => health.stop());
    void helper.ready
      .catch(() => null)
      .then((h) => {
        voice.setHealth(h);
        console.log(describeHealth(h));
        if (quietHidden()) background('whisper unload', helperClient.sttUnload(), ' (helper unavailable?)');
        const notice = voice.startupNotice();
        if (notice) {
          shownNoEars = notice === NOTICE_NO_EARS;
          noticeChannel.post(notice);
        }
        // Started exactly once, after ready settled: a second start() while a ping is in flight would double the chain.
        health.start(h);
      })
      .catch((err: unknown) => log(`[voice] helper startup handling failed: ${err instanceof Error ? err.message : String(err)}`));
  }

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'));
  }
});

app.on('window-all-closed', () => app.quit());
