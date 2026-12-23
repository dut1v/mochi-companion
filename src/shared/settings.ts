import { readFileSync } from 'node:fs';
import { DEFAULT_SEARCH_URL, safeUrl } from '../main/tools/web';
import { isOutfit } from './outfits';
import { isPersonality } from './personalities';
import type { Chattiness, Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  userName: '',
  outfit: 'vest',
  personality: 'tsundere',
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
  quiet: { autoFullscreen: true, games: [], ignoreFullscreenApps: [] },
  tools: { enabled: true, searchUrl: DEFAULT_SEARCH_URL, extraApps: {} }
};

export function isChattiness(v: unknown): v is Chattiness {
  return v === 'quiet' || v === 'normal' || v === 'chatty';
}

/** A finite number of hours from 0.5 to 12. */
export function isLongSessionHours(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0.5 && v <= 12;
}

const ABSOLUTE_WINDOWS_PATH = /^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/])/i;

/** An absolute Windows path to an .exe or .lnk. */
export function isExtraAppPath(v: unknown): v is string {
  return typeof v === 'string' && ABSOLUTE_WINDOWS_PATH.test(v) && /\.(exe|lnk)$/i.test(v);
}

/** Trims, drops empty lines and case-insensitive duplicates (first one wins). */
export function cleanList(v: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of v) {
    const x = raw.trim();
    const key = x.toLowerCase();
    if (x === '' || seen.has(key)) continue;
    seen.add(key);
    out.push(x);
  }
  return out;
}

function defaults(): Settings {
  const d = DEFAULT_SETTINGS;
  return {
    ...d,
    ollama: { ...d.ollama },
    voice: { ...d.voice },
    events: { ...d.events, ignoreApps: [...d.events.ignoreApps], ignoreTitleWords: [...d.events.ignoreTitleWords] },
    quiet: { ...d.quiet, games: [...d.quiet.games], ignoreFullscreenApps: [...d.quiet.ignoreFullscreenApps] },
    tools: { ...d.tools, extraApps: { ...d.tools.extraApps } }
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

function extraApps(sec: Record<string, unknown>): Record<string, string> {
  const v = sec['extraApps'];
  if (v === undefined) return {};
  if (!isObject(v)) {
    console.warn('[settings] tools.extraApps must be an object of name: path, using none');
    return {};
  }
  const out: Record<string, string> = {};
  for (const [name, path] of Object.entries(v)) {
    if (name.trim() !== '' && isExtraAppPath(path)) out[name] = path;
    else console.warn('[settings] tools.extraApps: an entry that is not an absolute .exe or .lnk path was dropped');
  }
  return out;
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
    let outfit = base.outfit;
    if (parsed['outfit'] !== undefined) {
      if (isOutfit(parsed['outfit'])) outfit = parsed['outfit'];
      else console.warn(`[settings] unknown outfit ${JSON.stringify(parsed['outfit'])}, using '${outfit}'`);
    }
    let personality = base.personality;
    if (parsed['personality'] !== undefined) {
      if (isPersonality(parsed['personality'])) personality = parsed['personality'];
      else console.warn(`[settings] unknown personality ${JSON.stringify(parsed['personality'])}, using '${personality}'`);
    }
    const voice = { ...base.voice, ...section(parsed, 'voice') } as Settings['voice'];
    if (voice.mode !== 'silent' && voice.mode !== 'sounds' && voice.mode !== 'speech') {
      console.warn(`[settings] unknown voice.mode ${JSON.stringify(voice.mode)}, using 'silent'`);
      voice.mode = 'silent';
    }

    const ev = section(parsed, 'events');
    let chattiness = base.events.chattiness;
    if (ev['chattiness'] !== undefined) {
      const c = ev['chattiness'];
      if (isChattiness(c)) chattiness = c;
      else console.warn(`[settings] unknown events.chattiness ${JSON.stringify(c)}, using 'normal'`);
    }
    let longSessionHours = base.events.longSessionHours;
    if (ev['longSessionHours'] !== undefined) {
      const h = ev['longSessionHours'];
      if (isLongSessionHours(h)) longSessionHours = h;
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

    const t = section(parsed, 'tools');
    let searchUrl = base.tools.searchUrl;
    if (t['searchUrl'] !== undefined) {
      const u = typeof t['searchUrl'] === 'string' ? safeUrl(t['searchUrl']) : null;
      if (u) searchUrl = u;
      else console.warn('[settings] tools.searchUrl must be an http(s) address, using the default');
    }
    const tools = { enabled: bool(t, 'tools', 'enabled', base.tools.enabled), searchUrl, extraApps: extraApps(t) };

    return {
      ...base,
      ...(parsed as Partial<Settings>),
      outfit,
      personality,
      ollama: { ...base.ollama, ...section(parsed, 'ollama') },
      voice,
      events,
      quiet,
      tools
    };
  } catch (err) {
    console.warn(`[settings] invalid JSON in ${filePath}, using defaults:`, err);
    return defaults();
  }
}
