export interface BlinkOptions {
  minGapMs: number;
  maxGapMs: number;
  blinkMs: number;
}

const DEFAULTS: BlinkOptions = { minGapMs: 2000, maxGapMs: 6000, blinkMs: 150 };

/** Produces a blink weight 0..1 (triangle over `blinkMs`) at random intervals. */
export class BlinkScheduler {
  private gapLeft: number; // ms until the next blink starts
  private blinkElapsed = 0; // ms into the current blink; -1 when not blinking
  private weight = 0;

  constructor(
    private readonly rng: () => number = Math.random,
    private readonly opts: BlinkOptions = DEFAULTS
  ) {
    this.gapLeft = this.nextGap();
    this.blinkElapsed = -1;
  }

  update(dtMs: number): number {
    let left = dtMs;
    this.weight = 0;
    while (left > 0) {
      if (this.blinkElapsed < 0) {
        if (left < this.gapLeft) {
          this.gapLeft -= left;
          return 0;
        }
        left -= this.gapLeft;
        this.gapLeft = 0;
        this.blinkElapsed = 0;
      }
      const remaining = this.opts.blinkMs - this.blinkElapsed;
      if (left < remaining) {
        this.blinkElapsed += left;
        const half = this.opts.blinkMs / 2;
        const t = this.blinkElapsed;
        this.weight = t <= half ? t / half : (this.opts.blinkMs - t) / half;
        return this.weight;
      }
      left -= remaining;
      this.blinkElapsed = -1;
      this.gapLeft = this.nextGap();
    }
    return this.weight;
  }

  private nextGap(): number {
    return this.opts.minGapMs + this.rng() * (this.opts.maxGapMs - this.opts.minGapMs);
  }
}
