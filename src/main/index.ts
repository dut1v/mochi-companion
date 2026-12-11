import { app, session } from 'electron';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadSettings } from '../shared/settings';
import { buildSystemPrompt, parseCharacter, type CharacterSheet } from './brain/character';
import { Conversation } from './brain/conversation';
import { registerBrainIpc } from './brain/brain-ipc';
import type { OllamaSettings } from '../shared/types';
import { createOllamaChat, ensureOllama, pingOllama, warmUpModel } from './brain/ollama';
import { createOverlayWindow } from './overlay/overlay-window';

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

  // Deny every permission request for now (plan 2 will allowlist 'media' for the microphone).
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));

  const win = createOverlayWindow({
    preload: join(__dirname, '../preload/index.js'),
    statePath: join(app.getPath('userData'), 'window-state.json'),
    settings
  });
  const conversation = new Conversation({
    chat: createOllamaChat(settings.ollama),
    systemPrompt: () => buildSystemPrompt(sheet, { userName: settings.userName, now: new Date() })
  });
  registerBrainIpc(win, conversation);
  startOllamaInBackground(settings.ollama);

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'));
  }
});

app.on('window-all-closed', () => app.quit());
