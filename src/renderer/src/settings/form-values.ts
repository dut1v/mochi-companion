/** 'keepass.exe' -> 'Keepass': what a list shows; the full file name is what is saved. */
export function appLabel(exe: string): string {
  const stem = exe.replace(/(?!^)\.exe$/i, '');
  return stem.charAt(0).toUpperCase() + stem.slice(1);
}

/** What was typed or pasted (a name, a file name, a whole path) as a program's file name; '' if there is none. */
export function exeName(typed: string): string {
  const file = typed.replace(/"/g, '').trim().split(/[\\/]/).at(-1)!.trim();
  return file === '' || /\.(exe|scr|com)$/i.test(file) ? file : `${file}.exe`;
}

/** The list with the item at its end; the same list if it is empty or there already, in any letters. */
export function withItem(list: string[], item: string): string[] {
  const value = item.trim();
  if (value === '' || list.some((x) => x.toLowerCase() === value.toLowerCase())) return list;
  return [...list, value];
}

/** Lists and flat records by what is in them, anything else by ===. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => v === b[i]);
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    const ea = Object.entries(a as Record<string, unknown>);
    const eb = b as Record<string, unknown>;
    return ea.length === Object.keys(eb).length && ea.every(([k, v]) => k in eb && v === eb[k]);
  }
  return a === b;
}
