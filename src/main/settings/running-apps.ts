/** Names for the "Add a running app…" lists: unique, no Mochi itself, no Store host, A-Z ignoring case. */
export function runningAppChoices(windowApps: readonly string[], selfExe: string): string[] {
  const skip = new Set([selfExe.toLowerCase(), 'applicationframehost.exe']);
  const seen = new Map<string, string>();
  for (const name of windowApps) {
    const key = name.toLowerCase();
    if (skip.has(key) || seen.has(key)) continue;
    seen.set(key, name);
  }
  return [...seen.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, name]) => name);
}
