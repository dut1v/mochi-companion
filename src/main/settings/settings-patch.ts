import { isAbsolute, relative, sep } from 'node:path';
import { cleanList, isBodyKind, isChattiness, isExtraAppPath, isLongSessionHours, resolveFromRoot } from '../../shared/settings';
import type { Settings, SettingsField, SettingsForm, SettingsPatch } from '../../shared/types';
import { safeUrl } from '../tools/web';
import type { SettingPath } from '../settings-file';

export const FIELD_PATHS: Record<Exclude<SettingsField, 'autostart'>, SettingPath> = {
  userName: ['userName'],
  body: ['body'],
  vrmPath: ['vrmPath'],
  chattiness: ['events', 'chattiness'],
  eventsEnabled: ['events', 'enabled'],
  ignoreApps: ['events', 'ignoreApps'],
  ignoreTitleWords: ['events', 'ignoreTitleWords'],
  longSessionHours: ['events', 'longSessionHours'],
  games: ['quiet', 'games'],
  ignoreFullscreenApps: ['quiet', 'ignoreFullscreenApps'],
  autoFullscreen: ['quiet', 'autoFullscreen'],
  toolsEnabled: ['tools', 'enabled'],
  searchUrl: ['tools', 'searchUrl'],
  extraApps: ['tools', 'extraApps']
};

export const RESTART_FIELDS: readonly SettingsField[] = ['toolsEnabled', 'searchUrl', 'extraApps', 'longSessionHours'];

const LIST_ERROR = 'Up to 100 lines of up to 100 characters.';
const FLAG_ERROR = 'Must be on or off.';
const EXTRA_APPS_ERROR = 'Each line: Name = C:\\full\\path\\app.exe (or .lnk).';

interface CheckContext {
  root: string;
  checkVrm: (fullPath: string) => string | null;
  live2dAvailable: boolean;
}
type Check = (v: unknown, ctx: CheckContext) => { value: unknown } | { error: string };

function flag(v: unknown): ReturnType<Check> {
  return typeof v === 'boolean' ? { value: v } : { error: FLAG_ERROR };
}

function list(v: unknown): ReturnType<Check> {
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) return { error: LIST_ERROR };
  const cleaned = cleanList(v as string[]);
  if (cleaned.length > 100 || cleaned.some((x) => x.length > 100)) return { error: LIST_ERROR };
  return { value: cleaned };
}

function storedVrmPath(root: string, full: string): string {
  const rel = relative(root, full);
  if (rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)) return rel.split(sep).join('/');
  return full;
}

const CHECKS: Record<SettingsField, Check> = {
  userName: (v) => {
    if (typeof v !== 'string') return { error: 'Up to 40 characters, no line breaks.' };
    const t = v.trim();
    // eslint-disable-next-line no-control-regex
    if (t.length > 40 || /[\u0000-\u001f\u007f]/.test(t)) return { error: 'Up to 40 characters, no line breaks.' };
    return { value: t };
  },
  body: (v, { live2dAvailable }) => {
    if (!isBodyKind(v)) return { error: 'Pick 3D or Drawn.' };
    return v === 'live2d' && !live2dAvailable ? { error: 'This copy has no drawn Mochi.' } : { value: v };
  },
  vrmPath: (v, { root, checkVrm }) => {
    if (typeof v !== 'string' || v.trim() === '') return { error: 'Pick a .vrm file.' };
    const full = resolveFromRoot(root, v.trim());
    const err = checkVrm(full);
    if (err !== null) return { error: err || 'Pick a .vrm file.' };
    return { value: storedVrmPath(root, full) };
  },
  chattiness: (v) => (isChattiness(v) ? { value: v } : { error: 'Pick Quiet, Normal or Chatty.' }),
  eventsEnabled: flag,
  ignoreApps: list,
  ignoreTitleWords: list,
  longSessionHours: (v) => (isLongSessionHours(v) ? { value: v } : { error: 'From 0.5 to 12 hours.' }),
  games: list,
  ignoreFullscreenApps: list,
  autoFullscreen: flag,
  toolsEnabled: flag,
  searchUrl: (v) => {
    const u = typeof v === 'string' ? safeUrl(v) : null;
    return u ? { value: u } : { error: 'Must be an http(s) address.' };
  },
  extraApps: (v) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return { error: EXTRA_APPS_ERROR };
    const out: Record<string, string> = {};
    for (const [name, path] of Object.entries(v)) {
      const n = name.trim();
      if (n.length < 1 || n.length > 40 || !isExtraAppPath(path)) return { error: EXTRA_APPS_ERROR };
      out[n] = path;
    }
    return { value: out };
  },
  autostart: flag
};

/** Checks a patch coming from the settings window; nothing from the page is trusted. */
export function validatePatch(
  input: unknown,
  root: string,
  checkVrm: (fullPath: string) => string | null,
  live2dAvailable: boolean
): { ok: true; patch: SettingsPatch } | { ok: false; errors: Partial<Record<SettingsField, string>> } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { ok: false, errors: {} };
  const patch: Record<string, unknown> = {};
  const errors: Partial<Record<SettingsField, string>> = {};
  for (const field of Object.keys(CHECKS) as SettingsField[]) {
    if (!Object.prototype.hasOwnProperty.call(input, field)) continue;
    const r = CHECKS[field]((input as Record<string, unknown>)[field], { root, checkVrm, live2dAvailable });
    if ('error' in r) errors[field] = r.error;
    else patch[field] = r.value;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, patch: patch as SettingsPatch };
}

/** The settings window's view of the live settings. */
export function formOf(s: Settings, autostart: boolean): SettingsForm {
  return {
    userName: s.userName,
    body: s.body,
    vrmPath: s.vrmPath,
    chattiness: s.events.chattiness,
    eventsEnabled: s.events.enabled,
    ignoreApps: [...s.events.ignoreApps],
    ignoreTitleWords: [...s.events.ignoreTitleWords],
    longSessionHours: s.events.longSessionHours,
    games: [...s.quiet.games],
    ignoreFullscreenApps: [...s.quiet.ignoreFullscreenApps],
    autoFullscreen: s.quiet.autoFullscreen,
    toolsEnabled: s.tools.enabled,
    searchUrl: s.tools.searchUrl,
    extraApps: { ...s.tools.extraApps },
    autostart
  };
}
