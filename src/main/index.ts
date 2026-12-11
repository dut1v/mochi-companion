import { app } from 'electron';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadSettings } from '../shared/settings';
import { buildSystemPrompt, parseCharacter, type CharacterSheet } from './brain/character';
import { Conversation } from './brain/conversation';
import { registerBrainIpc } from './brain/brain-ipc';
import { createOllamaChat, ensureOllama, pingOllama } from './brain/ollama';
import { createOverlayWindow } from './overlay/overlay-window';

function loadCharacter(path: string): CharacterSheet {
  try {
    return parseCharacter(readFileSync(path, 'utf8'));
  } catch (err) {
    console.error(`[brain] can't load ${path}, using fallback character:`, err);
    return { name: 'Mochi', body: '' };
  }
}

function startOllamaInBackground(host: string): void {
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
    .then((ok) => console.log(`[ollama] ensureOllama: ${ok ? 'reachable' : 'NOT reachable'} at ${host}`))
    .catch((err) => console.error('[ollama] ensureOllama failed:', err));
}

app.whenReady().then(() => {
  const root = app.getAppPath();
  const settings = loadSettings(join(root, 'config', 'settings.json'));
  const sheet = loadCharacter(join(root, 'config', 'character.md'));
  if (!settings.ollama.model) console.warn('[brain] ollama.model is empty in config/settings.json; chat will fail');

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
  startOllamaInBackground(settings.ollama.host);

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'));
  }
});

app.on('window-all-closed', () => app.quit());
