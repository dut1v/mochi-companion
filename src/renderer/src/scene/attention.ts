import type { Point } from '../../../shared/types';
import { BlinkScheduler } from './blink';
import { Doze } from './doze';
import { eyelidWeight } from './eyelids';

const HEAD_SMOOTHING_PER_S = 6; // exponential rate; frame-rate independent
/** How fast the eyelid floor (petting, stretching) eases toward its target, per second (~0.1 s to mostly there). */
export const EYELID_FLOOR_RATE = 11;

export interface AttentionInput {
  cursorNdc: Point | null;
  /** Eyelids at least this closed, 0..1. */
  minClosed: number;
  /** Eyes open over dozing; the dozing head tilt goes too. */
  forceOpen: boolean;
  dozing: boolean;
}

export interface AttentionState {
  /** Eyelids, 0 open .. 1 shut: blink, doze and the floor together. */
  closed: number;
  /** Smoothed cursor, -1..1 (right and up are positive), faded out by dozing. */
  x: number;
  y: number;
  /** Smoothed doze head drop, 0..1. */
  drop: number;
}

const clamp = (v: number): number => Math.max(-1, Math.min(1, v));

/** Where she looks and how open her eyes are, for any body: each turns this into its own angles. */
export class Attention {
  private readonly doze = new Doze();
  private readonly state: AttentionState = { closed: 0, x: 0, y: 0, drop: 0 };
  private floor = 0;

  constructor(private readonly blink = new BlinkScheduler()) {}

  /** The returned object is reused by the next call. */
  update(dtSec: number, input: AttentionInput): AttentionState {
    this.doze.set(input.dozing);
    // Forced open (poked while dozing) wakes the doze; if she is still dozing afterwards the eyes and
    // head drift back down over the doze close time, no jump.
    if (input.forceOpen) this.doze.wake();
    const asleep = input.forceOpen ? 0 : this.doze.update(dtSec);
    this.floor += (input.minClosed - this.floor) * (1 - Math.exp(-EYELID_FLOOR_RATE * dtSec));

    // Dozing: the cursor matters less and the head drops. No cursor: straight ahead.
    const s = this.state;
    const k = 1 - Math.exp(-HEAD_SMOOTHING_PER_S * dtSec);
    s.x += (clamp(input.cursorNdc?.x ?? 0) * (1 - asleep) - s.x) * k;
    s.y += (clamp(input.cursorNdc?.y ?? 0) * (1 - asleep) - s.y) * k;
    s.drop += (asleep - s.drop) * k;
    s.closed = eyelidWeight(this.blink.update(dtSec * 1000), asleep, this.floor);
    return s;
  }
}
