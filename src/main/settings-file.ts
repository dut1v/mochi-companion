import { readFileSync, renameSync, writeFileSync } from 'node:fs';

/**
 * New text of config/settings.json with `section.key` set, or null when the file
 * is not something we can safely rewrite (the caller must then leave it alone).
 */
export function withSetting(raw: string | null, section: string, key: string, value: unknown): string | null {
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
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    obj = parsed as Record<string, unknown>;
  }
  const current = obj[section];
  if (current !== undefined && (typeof current !== 'object' || current === null || Array.isArray(current))) return null;
  obj[section] = { ...(current as Record<string, unknown> | undefined), [key]: value };
  return JSON.stringify(obj, null, 2) + '\n';
}

/** Writes one setting through a temp file; throws (and leaves the file alone) when it can't. */
export function saveSetting(path: string, section: string, key: string, value: unknown): void {
  let raw: string | null = null;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  const text = withSetting(raw, section, key, value);
  if (text === null) throw new Error('config/settings.json is not a JSON object, not saved');
  const tmp = path + '.tmp';
  writeFileSync(tmp, text, 'utf8');
  renameSync(tmp, path);
}
