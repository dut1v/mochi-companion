import type { Chattiness } from '../../shared/types';
import type { PcEvent } from './types';

export type TouchEvent = Extract<PcEvent, { kind: 'pet' | 'poke' }>;

/** Minimum pause between spoken reactions to touches. */
export const TOUCH_GAP_MS: Record<Chattiness, number> = {
  quiet: 600_000,
  normal: 180_000,
  chatty: 60_000,
};

export interface TouchState {
  enabled: boolean;
  chattiness: Chattiness;
  snoozed: boolean;
  quiet: boolean;
  busy: boolean;
}

export type TouchVerdict = 'speak' | 'disabled' | 'snoozed' | 'quiet' | 'busy' | 'cooldown';

/** Paces spoken answers to touches; touches never go through the director. */
export class TouchWords {
  private lastSpokenAt: number | null = null;

  /** Checks in this order: disabled, snoozed, quiet, busy, cooldown. 'speak' reserves the gap at `now`. */
  consider(now: number, s: TouchState): TouchVerdict {
    if (!s.enabled) return 'disabled';
    if (s.snoozed) return 'snoozed';
    if (s.quiet) return 'quiet';
    if (s.busy) return 'busy';
    if (this.lastSpokenAt !== null && now - this.lastSpokenAt < TOUCH_GAP_MS[s.chattiness]) return 'cooldown';
    this.lastSpokenAt = now;
    return 'speak';
  }
}

/** Checks data from the renderer: kind pet, or kind poke with where head|body and an integer count >= 1 (above 99 -> 99). */
export function parseTouch(raw: unknown): TouchEvent | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.kind === 'pet') return { kind: 'pet' };
  if (r.kind !== 'poke') return null;
  if (r.where !== 'head' && r.where !== 'body') return null;
  if (typeof r.count !== 'number' || !Number.isInteger(r.count) || r.count < 1) return null;
  return { kind: 'poke', where: r.where, count: Math.min(r.count, 99) };
}
