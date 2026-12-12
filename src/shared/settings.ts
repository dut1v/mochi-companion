import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import type { Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  vrmPath: 'resources/models/sample.vrm',
  userName: '',
  ollama: {
    host: 'http://127.0.0.1:11434',
    model: '',
    keepAlive: '30m',
    disableThinking: true
  },
  voice: {
    enabled: true,
    mode: 'silent',
    port: 8765,
    voice: 'af_heart',
    speed: 1.0,
    volume: 0.9,
    hotkey: '`',
    whisperModel: 'medium',
    silenceMs: 1000
  }
};

function defaults(): Settings {
  return { ...DEFAULT_SETTINGS, ollama: { ...DEFAULT_SETTINGS.ollama }, voice: { ...DEFAULT_SETTINGS.voice } };
}

export function loadSettings(filePath: string): Settings {
  let raw: string;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch {
    return defaults();
  }
  try {
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, '')) as Partial<Settings>;
    const base = defaults();
    const voice = { ...base.voice, ...(parsed.voice ?? {}) };
    if (voice.mode !== 'silent' && voice.mode !== 'sounds' && voice.mode !== 'speech') {
      console.warn(`[settings] unknown voice.mode ${JSON.stringify(voice.mode)}, using 'silent'`);
      voice.mode = 'silent';
    }
    return {
      ...base,
      ...parsed,
      ollama: { ...base.ollama, ...(parsed.ollama ?? {}) },
      voice
    };
  } catch (err) {
    console.warn(`[settings] invalid JSON in ${filePath}, using defaults:`, err);
    return defaults();
  }
}

export function resolveFromRoot(root: string, p: string): string {
  return isAbsolute(p) ? p : join(root, p);
}