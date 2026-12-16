import { readFileSync, renameSync, writeFileSync } from 'node:fs';

export type SettingPath = [string] | [string, string];
export interface SettingChange {
  path: SettingPath;
  value: unknown;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * New text of config/settings.json with every change applied at once, or null when the
 * file is not something we can safely rewrite (the caller must then leave it alone).
 */
export function withSettings(raw: string | null, changes: SettingChange[]): string | null {
  let obj: Record<string, unknown>;
  if (raw === null) {
    obj = {};
  } else {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
    } catch {
      return null;
    }
    if (!isPlainObject(parsed)) return null;
    obj = parsed;
  }
  for (const { path, value } of changes) {
    if (path.length === 1) {
      obj[path[0]] = value;
      continue;
    }
    const [section, key] = path;
    const current = obj[section];
    if (current !== undefined && !isPlainObject(current)) return null;
    obj[section] = { ...current, [key]: value };
  }
  return JSON.stringify(obj, null, 2) + '\n';
}

/** Writes the changes through a temp file in one go; throws (and leaves the file alone) when it can't. */
export function saveSettings(path: string, changes: SettingChange[]): void {
  let raw: string | null = null;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  const text = withSettings(raw, changes);
  if (text === null) throw new Error('config/settings.json is not a JSON object, not saved');
  const tmp = path + '.tmp';
  writeFileSync(tmp, text, 'utf8');
  renameSync(tmp, path);
}

export function withSetting(raw: string | null, section: string, key: string, value: unknown): string | null {
  return withSettings(raw, [{ path: [section, key], value }]);
}

export function saveSetting(path: string, section: string, key: string, value: unknown): void {
  saveSettings(path, [{ path: [section, key], value }]);
}
