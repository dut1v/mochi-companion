export interface IgnoreRules {
  apps: readonly string[];
  titleWords: readonly string[];
}

/** True if the window must stay out of events, notes and prompt context. */
export function isIgnored(app: string, title: string, rules: IgnoreRules): boolean {
  const a = app.toLowerCase();
  if (rules.apps.some((x) => x.trim() !== '' && x.toLowerCase() === a)) return true;
  const t = title.toLowerCase();
  return rules.titleWords.some((word) => {
    const w = word.trim().toLowerCase();
    return w !== '' && t.includes(w);
  });
}
