const MIN_HIDE_MS = 4000;
const MAX_HIDE_MS = 15000;
const MS_PER_CHAR = 60;
const EDGE_MARGIN = 4;

/** How long a finished reply stays on screen: 60 ms per character, within [4 s, 15 s]. */
export function bubbleHideDelayMs(text: string): number {
  return Math.min(MAX_HIDE_MS, Math.max(MIN_HIDE_MS, MS_PER_CHAR * text.length));
}

/** Speech bubble drawn as DOM over the canvas. Size limits (360 px wide, 5 lines) live in CSS (.bubble). */
export class SpeechBubble {
  private readonly el: HTMLDivElement;
  private text = '';
  private hideTimer: ReturnType<typeof setTimeout> | undefined;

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

  /** The reply is complete: hide after a delay proportional to its length. */
  finish(): void {
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this.hideNow(), bubbleHideDelayMs(this.text));
  }

  /** Hide `ms` from now (replaces any pending hide); used to keep the bubble up while she speaks. */
  finishAfter(ms: number): void {
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this.hideNow(), ms);
  }

  hideNow(): void {
    clearTimeout(this.hideTimer);
    this.el.hidden = true;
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
