import { describe, expect, it } from 'vitest';
import { hideOverlay, showOverlay, type HideableWindow } from './visibility';

/** Chromium's rule: a page goes on drawing in a hidden window unless background throttling is on when it is hidden. */
class FakeWindow implements HideableWindow {
  destroyed = false;
  visible = true;
  drawing = true;
  level = '';
  onTop = false;
  private throttled = false;
  readonly webContents = {
    setBackgroundThrottling: (allowed: boolean) => {
      this.throttled = allowed;
      if (!allowed) this.drawing = true;
    }
  };
  isDestroyed(): boolean {
    return this.destroyed;
  }
  hide(): void {
    this.visible = false;
    if (this.throttled) this.drawing = false;
  }
  showInactive(): void {
    this.visible = true;
    this.drawing = true;
  }
  setAlwaysOnTop(_on: boolean, level: 'screen-saver' | 'floating'): void {
    this.level = level;
  }
  moveTop(): void {
    this.onTop = true;
  }
  /** Another window covers her: only a throttled page stops for that. */
  cover(): void {
    if (this.throttled) this.drawing = false;
  }
}

describe('hiding the overlay', () => {
  it('she stops drawing while she is hidden', () => {
    const win = new FakeWindow();
    hideOverlay(win);
    expect(win).toMatchObject({ visible: false, drawing: false });
  });

  it('shown again, she draws, even behind another window', () => {
    const win = new FakeWindow();
    hideOverlay(win);
    showOverlay(win, false);
    win.cover();
    expect(win).toMatchObject({ visible: true, drawing: true, level: 'floating', onTop: true });
  });

  it('a peek goes above a full-screen game', () => {
    const win = new FakeWindow();
    hideOverlay(win);
    showOverlay(win, true);
    expect(win.level).toBe('screen-saver');
  });

  it('a closed window is left alone', () => {
    const win = new FakeWindow();
    win.destroyed = true;
    hideOverlay(win);
    showOverlay(win, false);
    expect(win).toMatchObject({ visible: true, onTop: false });
  });
});
