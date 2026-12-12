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
  },
  events: {
    enabled: true,
    chattiness: 'normal',
    ignoreApps: ['KeePass.exe', 'KeePassXC.exe', '1Password.exe', 'Bitwarden.exe', 'Dashlane.exe', 'LastPass.exe', 'NordPass.exe', 'Enpass.exe', 'RoboForm.exe'],
    ignoreTitleWords: ['InPrivate', 'Incognito', 'Private Browsing', 'Приватный просмотр', 'Инкогнито', 'KeePass', 'Bitwarden', '1Password', 'LastPass'],
    longSessionHours: 2
  },
  quiet: { autoFullscreen: true, games: [], ignoreFullscreenApps: [] }
};

function defaults(): Settings {
  const d = DEFAULT_SETTINGS;
  return {
    ...d,
    ollama: { ...d.ollama },
    voice: { ...d.voice },
    events: { ...d.events, ignoreApps: [...d.events.ignoreApps], ignoreTitleWords: [...d.events.ignoreTitleWords] },
    quiet: { ...d.quiet, games: [...d.quiet.games], ignoreFullscreenApps: [...d.quiet.ignoreFullscreenApps] }
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** A section must be a plain object; anything else is replaced by {} with a warning. */
function section(parsed: Record<string, unknown>, name: string): Record<string, unknown> {
  const v = parsed[name];
  if (v === undefined) return {};
  if (isObject(v)) return v;
  console.warn(`[settings] ${name} is not an object, using defaults`);
  return {};
}

function bool(sec: Record<string, unknown>, name: string, key: string, fallback: boolean): boolean {
  const v = sec[key];
  if (v === undefined) return fallback;
  if (typeof v === 'boolean') return v;
  console.warn(`[settings] ${name}.${key} must be true or false, using ${fallback}`);
  return fallback;
}

function strings(sec: Record<string, unknown>, name: string, key: string, fallback: string[]): string[] {
  const v = sec[key];
  if (v === undefined) return [...fallback];
  if (!Array.isArray(v)) {
    console.warn(`[settings] ${name}.${key} must be a list of strings, using defaults`);
    return [...fallback];
  }
  const strs = v.filter((x): x is string => typeof x === 'string');
  if (strs.length !== v.length) console.warn(`[settings] ${name}.${key}: non-string entries dropped`);
  return strs.map((x) => x.trim()).filter((x) => x !== '');
}

export function loadSettings(filePath: string): Settings {
  let raw: string;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch {
    return defaults();
  }
  try {
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, '')) as unknown;
    if (!isObject(parsed)) {
      console.warn(`[settings] ${filePath} is not a JSON object, using defaults`);
      return defaults();
    }
    const base = defaults();
    const voice = { ...base.voice, ...section(parsed, 'voice') } as Settings['voice'];
    if (voice.mode !== 'silent' && voice.mode !== 'sounds' && voice.mode !== 'speech') {
      console.warn(`[settings] unknown voice.mode ${JSON.stringify(voice.mode)}, using 'silent'`);
      voice.mode = 'silent';
    }

    const ev = section(parsed, 'events');
    let chattiness = base.events.chattiness;
    if (ev['chattiness'] !== undefined) {
      const c = ev['chattiness'];
      if (c === 'quiet' || c === 'normal' || c === 'chatty') chattiness = c;
      else console.warn(`[settings] unknown events.chattiness ${JSON.stringify(c)}, using 'normal'`);
    }
    let longSessionHours = base.events.longSessionHours;
    if (ev['longSessionHours'] !== undefined) {
      const h = ev['longSessionHours'];
      if (typeof h === 'number' && Number.isFinite(h) && h >= 0.5 && h <= 12) longSessionHours = h;
      else console.warn(`[settings] events.longSessionHours must be 0.5..12, using ${longSessionHours}`);
    }
    const events = {
      enabled: bool(ev, 'events', 'enabled', base.events.enabled),
      chattiness,
      ignoreApps: strings(ev, 'events', 'ignoreApps', base.events.ignoreApps),
      ignoreTitleWords: strings(ev, 'events', 'ignoreTitleWords', base.events.ignoreTitleWords),
      longSessionHours
    };

    const q = section(parsed, 'quiet');
    const quiet = {
      autoFullscreen: bool(q, 'quiet', 'autoFullscreen', base.quiet.autoFullscreen),
      games: strings(q, 'quiet', 'games', base.quiet.games),
      ignoreFullscreenApps: strings(q, 'quiet', 'ignoreFullscreenApps', base.quiet.ignoreFullscreenApps)
    };

    return {
      ...base,
      ...(parsed as Partial<Settings>),
      ollama: { ...base.ollama, ...section(parsed, 'ollama') },
      voice,
      events,
      quiet
    };
  } catch (err) {
    console.warn(`[settings] invalid JSON in ${filePath}, using defaults:`, err);
    return defaults();
  }
}

export function resolveFromRoot(root: string, p: string): string {
  return isAbsolute(p) ? p : join(root, p);
}
