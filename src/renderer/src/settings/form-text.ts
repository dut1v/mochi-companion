import type { SettingsForm, SettingsPatch } from '../../../shared/types';

export function linesToList(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '');
}

export function listToLines(list: readonly string[]): string {
  return list.join('\n');
}

/** "Name = C:\path\app.exe" per line. badLines are 1-based; blank lines are skipped but still counted. */
export function parseExtraApps(text: string): { apps: Record<string, string>; badLines: number[] } {
  const apps: Record<string, string> = {};
  const badLines: number[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (line === '') return;
    const eq = line.indexOf('=');
    const name = eq < 0 ? '' : line.slice(0, eq).trim();
    const path = eq < 0 ? '' : line.slice(eq + 1).trim();
    if (name === '' || path === '') badLines.push(i + 1);
    else apps[name] = path;
  });
  return { apps, badLines };
}

export function extraAppsToLines(apps: Record<string, string>): string {
  return Object.entries(apps)
    .map(([name, path]) => `${name} = ${path}`)
    .join('\n');
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => v === b[i]);
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    const ea = Object.entries(a as Record<string, unknown>);
    const eb = b as Record<string, unknown>;
    return ea.length === Object.keys(eb).length && ea.every(([k, v]) => k in eb && v === eb[k]);
  }
  return a === b;
}

/** Only the fields whose value changed (lists and records compared by value). */
export function diffForm(before: SettingsForm, after: SettingsForm): SettingsPatch {
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof SettingsForm)[]) {
    if (!sameValue(before[key], after[key])) patch[key] = after[key];
  }
  return patch as SettingsPatch;
}

/** Appends a line unless it is already there (case-insensitive); leaves the text untouched when it is. */
export function addLine(text: string, line: string): string {
  const want = line.trim().toLowerCase();
  if (linesToList(text).some((l) => l.toLowerCase() === want)) return text;
  if (text.trim() === '') return line;
  return text.replace(/\s+$/, '') + '\n' + line;
}
