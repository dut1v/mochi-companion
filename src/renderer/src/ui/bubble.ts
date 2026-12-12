import { HideSchedule } from './hide-schedule';

const MIN_HIDE_MS = 4000;
const MAX_HIDE_MS = 15000;
const MS_PER_CHAR = 60;
const EDGE_MARGIN = 4;

/** How long a finished reply stays on screen: 60 ms per character, within [4 s, 15 s]. */
export function bubbleHideDelayMs(text: string): number {
  return Math.min(MAX_HIDE_MS, Math.max(MIN_HIDE_MS, MS_PER_CHAR * text.length));
}

/** Like bubbleHideDelayMs, but a notice may ask to stay at least `holdMs`. */
export function noticeHideDelayMs(text: string, holdMs?: number): number {
  return Math.max(bubbleHideDelayMs(text), holdMs ?? 0);
}

/** Speech bubble drawn as DOM over the canvas. Size limits (360 px wide, 5 lines) live in CSS (.bubble). */
export class SpeechBubble {
  private readonly el: HTMLDivElement;
  private text = '';
  private hideTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly schedule = new HideSchedule(() => performance.now());
  private hideCb: () => void = () => {};

  constructor(private readonly root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'bubble';
    this.el.hidden = true;
    root.appendChild(this.el);
  }

  get visible(): boolean {
    return !this.el.hidden;
  }

  /** Starts a fresh bubble: clears the text and cancels any pending hide. */
  show(): void {
    clearTimeout(this.hideTimer);
    this.schedule.reset();
    this.text = '';
    this.el.textContent = '';
    this.el.hidden = false;
  }

  append(delta: string): void {
    this.setText(this.text + delta);
  }

  setText(text: string): void {
    this.text = text;
    this.el.textContent = text;
    this.el.scrollTop = this.el.scrollHeight; // overflow: keep the newest lines in view
  }

  /** The reply is complete: hide after a delay proportional to its length (at least `minMs` for notices). */
  finish(minMs?: number): void {
    this.arm(this.schedule.textDone(noticeHideDelayMs(this.text, minMs), false));
  }

  /** Called when the bubble hides by its own timer (not by hideNow()). */
  onHide(cb: () => void): void {
    this.hideCb = cb;
  }

  /** The reply is complete but a sound is still coming: hide only after both the text delay and the sound (audioDone). */
  finishAfterAudio(): void {
    this.arm(this.schedule.textDone(bubbleHideDelayMs(this.text), true));
  }

  /** The sound is over: hide at the later of the text delay and `ms` from now. */
  audioDone(ms: number): void {
    const delay = this.schedule.audioDone(ms);
    if (delay !== null) this.arm(delay);
  }

  hideNow(): void {
    clearTimeout(this.hideTimer);
    this.schedule.reset();
    this.el.hidden = true;
  }

  /** Replaces any pending hide timer; null (waiting for the sound) leaves none. */
  private arm(delayMs: number | null): void {
    clearTimeout(this.hideTimer);
    this.hideTimer =
      delayMs === null
        ? undefined
        : setTimeout(() => {
            this.hideNow();
            this.hideCb();
          }, delayMs);
  }

  /** Centers the bubble horizontally on `x` with its bottom edge at `y`, clamped inside the root. */
  positionAt(x: number, y: number): void {
    if (this.el.hidden) return;
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const maxLeft = Math.max(EDGE_MARGIN, this.root.clientWidth - w - EDGE_MARGIN);
    const maxTop = Math.max(EDGE_MARGIN, this.root.clientHeight - h - EDGE_MARGIN);
    const left = Math.min(maxLeft, Math.max(EDGE_MARGIN, x - w / 2));
    const top = Math.min(maxTop, Math.max(EDGE_MARGIN, y - h));
    this.el.style.left = `${Math.round(left)}px`;
    this.el.style.top = `${Math.round(top)}px`;
  }
}
