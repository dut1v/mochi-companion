import { ACTION_MS, type BodyAction } from './body-intent';

// Timing every body shares: how long her tail's waves are and how a small action swells and fades.

export const SWAY_PERIOD_S = 3.2; // neutral: slow sway
export const WAG_PERIOD_S = 0.9; // happy: quicker wag
export const LASH_PERIOD_S = 0.45; // annoyed, poked: sharp lashing
export const SWISH_PERIOD_S = 2.4; // embarrassed, petting: slow, wide swish
/** Exponent < 1 squares the lash wave off, so the tail snaps from side to side. */
export const LASH_SNAP = 0.4;

// ---- Action envelopes: every action's strength over ACTION_MS[kind].
/** shift, glance, stretch: rise over this share of the run, hold, fall over the same share at the end. */
const HOLD_EDGE = 0.25;
/** ear-twitch, tail-flick, flinch: rise to a peak at this share of the run, then fall over the rest. */
const PEAK_AT = 0.3;

/** 0 -> 1 with a flat start and end, so no frame jumps. */
const smoothstep = (t: number) => t * t * (3 - 2 * t);

/** 0..1 strength of an action `elapsedMs` after it started; 0 at the start, at ACTION_MS[kind] and after. */
export function actionEnvelope(kind: BodyAction['kind'], elapsedMs: number): number {
  const p = elapsedMs / ACTION_MS[kind];
  if (!(p > 0 && p < 1)) return 0; // exactly 0 outside the run (and for NaN)
  switch (kind) {
    case 'shift':
    case 'glance':
    case 'stretch':
      return smoothstep(Math.min(1, p / HOLD_EDGE, (1 - p) / HOLD_EDGE));
    case 'ear-twitch':
    case 'tail-flick':
    case 'flinch':
      return smoothstep(p < PEAK_AT ? p / PEAK_AT : (1 - p) / (1 - PEAK_AT));
  }
}

/** One kind of action in play: its time since start (a repeat starts it over) and its envelope. */
export class ActionTimer {
  private elapsedMs = -1; // < 0: not playing

  constructor(private readonly kind: BodyAction['kind']) {}

  start(): void {
    this.elapsedMs = 0;
  }

  /** Advances by dt (s) and returns the envelope; 0 when not playing. */
  step(dt: number): number {
    if (this.elapsedMs < 0) return 0;
    this.elapsedMs += dt * 1000;
    const k = actionEnvelope(this.kind, this.elapsedMs);
    if (this.elapsedMs >= ACTION_MS[this.kind]) this.elapsedMs = -1;
    return k;
  }
}
