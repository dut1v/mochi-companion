import type { Emotion } from '../../../shared/types';

/** Target VRM expression weights for each emotion. */
export const EMOTION_EXPRESSIONS: Record<Emotion, Record<string, number>> = {
  neutral: {},
  happy: { happy: 1 },
  annoyed: { angry: 0.7 },
  embarrassed: { happy: 0.35, surprised: 0.25 },
  sad: { sad: 0.8 },
  surprised: { surprised: 0.9 },
  sleepy: { relaxed: 0.6 },
};

/**
 * VRM presets may set `overrideMouth` (e.g. 'blend'), which scales the mouth expressions down while
 * they are active and would mute the `aa` lip sync. Turns that off for the named expressions.
 */
export function disableMouthOverrides(
  manager: { getExpression(name: string): { overrideMouth: string } | null },
  names: Iterable<string>,
): void {
  for (const name of names) {
    const expression = manager.getExpression(name);
    if (expression) expression.overrideMouth = 'none';
  }
}

/** Moves `current` weights toward `target`; keys that decay below 0.001 toward 0 are dropped. */
export function blendExpressions(
  current: Record<string, number>,
  target: Record<string, number>,
  dt: number,
  ratePerSec = 5,
): Record<string, number> {
  const k = Math.min(1, ratePerSec * dt);
  const out: Record<string, number> = {};
  for (const key of new Set([...Object.keys(current), ...Object.keys(target)])) {
    const cur = current[key] ?? 0;
    const tgt = target[key] ?? 0;
    const v = cur + (tgt - cur) * k;
    if (v < 0.001 && tgt === 0) continue;
    out[key] = v;
  }
  return out;
}
