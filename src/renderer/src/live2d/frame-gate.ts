import type { MixedFrame, ParamRange } from './frame-mixer';

const MAX_STEP_S = 0.1;
/** A frame this much ahead of its time (share of the interval) still counts as on time. */
const EARLY = 0.25;

/** Keeps a fast screen from drawing her more often than needed. */
export class FrameGate {
  private last: number | null = null;
  /** The moment the last frame was meant for. */
  private slot = 0;

  /** Lets at most maxFps frames through; returns the seconds since the last one (at most 0.1), or null to skip. */
  next(nowMs: number, maxFps: number): number | null {
    const intervalMs = 1000 / maxFps;
    const due = this.slot + intervalMs;
    if (this.last !== null && nowMs < due - EARLY * intervalMs) return null;
    const stepS = this.last === null ? 0 : (nowMs - this.last) / 1000;
    this.last = nowMs;
    // Counted from when this one was due, unless she fell behind (a pause, a slow screen).
    this.slot = nowMs - due > intervalMs ? nowMs : due;
    return Math.min(stepS, MAX_STEP_S);
  }
}

/** Working out her shape is what a frame costs (about 7 ms), so slow moves get fewer frames. */
export const CALM_FPS = 30;
export const LIVELY_FPS = 60;
/** A part that crosses this many of its ranges in a second moves fast. The idle loop stays under 0.8, the talking one under 1.25. */
const FAST_PER_S = 1.3;
export const LINGER_S = 0.5;

/** How often she has to be drawn right now, judged by how fast she moves. */
export class FramePace {
  private readonly before = new Map<string, number>();
  private livelyS = 0;

  constructor(private readonly params: ReadonlyMap<string, ParamRange>) {}

  next({ values, tail }: MixedFrame, dtSec: number): number {
    let fast = false;
    for (const [id, p] of this.params) {
      const v = (values.get(id) ?? p.def) + (tail.get(id) ?? 0);
      const moved = Math.abs(v - (this.before.get(id) ?? v));
      if (dtSec > 0 && moved > FAST_PER_S * (p.max - p.min) * dtSec) fast = true;
      this.before.set(id, v);
    }
    this.livelyS = fast ? LINGER_S : Math.max(0, this.livelyS - dtSec);
    return this.livelyS > 0 ? LIVELY_FPS : CALM_FPS;
  }
}
