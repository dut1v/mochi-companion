/** The part of BrowserWindow that hiding needs. */
export interface HideableWindow {
  isDestroyed(): boolean;
  hide(): void;
  showInactive(): void;
  setAlwaysOnTop(on: boolean, level: 'screen-saver' | 'floating'): void;
  moveTop(): void;
  readonly webContents: { setBackgroundThrottling(allowed: boolean): void };
}

/**
 * Hidden means a game is running, as a rule, so she must not cost anything then. The overlay runs without background
 * throttling (it would freeze her behind other windows), and such a page draws on even in a hidden window.
 */
export function hideOverlay(win: HideableWindow): void {
  if (win.isDestroyed()) return;
  win.webContents.setBackgroundThrottling(true); // before hide(): it counts at the moment of hiding
  win.hide();
}

/** peek: above a full-screen game, for a short look. */
export function showOverlay(win: HideableWindow, peek: boolean): void {
  if (win.isDestroyed()) return;
  win.webContents.setBackgroundThrottling(false);
  win.setAlwaysOnTop(true, peek ? 'screen-saver' : 'floating');
  win.showInactive();
  win.moveTop();
}
