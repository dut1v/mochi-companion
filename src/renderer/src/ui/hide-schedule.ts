/** When the bubble hides: the later of the text-length timer and the end of the sound plus a tail. Pure, clock injected. */
export class HideSchedule {
  private textDueAt = 0;
  private waiting = false; // text is done, the hide waits for audioDone()

  constructor(private readonly now: () => number) {}

  /** Reply text complete. Returns ms until hide, or null while it waits for audioDone. */
  textDone(textDelayMs: number, waitForAudio: boolean): number | null {
    this.textDueAt = this.now() + textDelayMs;
    this.waiting = waitForAudio;
    return waitForAudio ? null : textDelayMs;
  }

  /** Audio finished. Returns ms until hide = max(textDueAt, now + tailMs) - now, or null if nothing waits. */
  audioDone(tailMs: number): number | null {
    if (!this.waiting) return null;
    this.waiting = false;
    const now = this.now();
    return Math.max(this.textDueAt, now + tailMs) - now;
  }

  reset(): void {
    this.waiting = false;
    this.textDueAt = 0;
  }
}
