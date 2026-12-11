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
  }
};

function defaults(): Settings {
  return { ...DEFAULT_SETTINGS, ollama: { ...DEFAULT_SETTINGS.ollama } };
}

export function loadSettings(filePath: string): Settings {
  let raw: string;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch {
    return defaults();
  }
  try {
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const base = defaults();
    return { ...base, ...parsed, ollama: { ...base.ollama, ...(parsed.ollama ?? {}) } };
  } catch (err) {
    console.warn(`[settings] invalid JSON in ${filePath}, using defaults:`, err);
    return defaults();
  }
}

export function resolveFromRoot(root: string, p: string): string {
  return isAbsolute(p) ? p : join(root, p);
}