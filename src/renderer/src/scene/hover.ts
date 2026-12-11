/** Decides whether the overlay window should catch the mouse (true) or be click-through (false). */
export class HoverTracker {
  private overOpaque = false;
  private forced = false;

  constructor(private readonly alphaThreshold = 16) {}

  private get state(): boolean {
    return this.forced || this.overOpaque;
  }

  private apply(change: () => void): boolean | null {
    const before = this.state;
    change();
    const after = this.state;
    return after === before ? null : after;
  }

  update(alpha: number): boolean | null {
    return this.apply(() => {
      this.overOpaque = alpha > this.alphaThreshold;
    });
  }

  setForced(on: boolean): boolean | null {
    return this.apply(() => {
      this.forced = on;
    });
  }
}
