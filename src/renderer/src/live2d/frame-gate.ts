const MAX_STEP_S = 0.1;
/** A frame this much ahead of its time (share of the interval) still counts as on time. */
const EARLY = 0.25;

/** Keeps a fast screen from drawing her more often than needed. */
export class FrameGate {
  private readonly intervalMs: number;
  private last: number | null = null;
  private due = 0;

  constructor(maxFps: number) {
    this.intervalMs = 1000 / maxFps;
  }

  /** Lets at most maxFps frames through; returns the seconds since the last one (at most 0.1), or null to skip. */
  next(nowMs: number): number | null {
    if (this.last !== null && nowMs < this.due - EARLY * this.intervalMs) return null;
    const stepS = this.last === null ? 0 : (nowMs - this.last) / 1000;
    this.last = nowMs;
    // The next one is due an interval after this one was, unless she fell behind (a pause, a slow screen).
    this.due = Math.max(this.due + this.intervalMs, nowMs);
    return Math.min(stepS, MAX_STEP_S);
  }
}
