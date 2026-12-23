import { BrowserWindow, screen } from 'electron';
import type { Point, Rect } from '../../shared/types';
import { placeMenu } from './menu-place';

/** The panel with room for its shadow (menu.html). */
const WIDTH = 322;
const FIRST_HEIGHT = 500;
const READY_TIMEOUT_MS = 3000;
const STRAY_POLL_MS = 1000;

export interface MenuWindowOptions {
  preload: string;
  /** Dev server origin (electron-vite). */
  devUrl?: string;
  /** The folder of the built pages, used when there is no devUrl. */
  dir: string;
  /** The page did not come up: something else must offer the way out. */
  onFailed(): void;
  log(line: string): void;
}

export interface MenuWindow {
  /** At the cursor. An open one is replaced. */
  open(): void;
  show(height: number): void;
  /** Back above everything: she has just come up, and she would cover it. */
  raise(): void;
  close(): void;
  current(): BrowserWindow | null;
}

const inside = (p: Point, r: Rect): boolean => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;

/** Her menu: a small window without a frame that lives until something else is clicked. */
export function createMenuWindow(o: MenuWindowOptions): MenuWindow {
  let win: BrowserWindow | null = null;
  let at: Point = { x: 0, y: 0 };
  let late: ReturnType<typeof setTimeout> | undefined;
  let stray: ReturnType<typeof setInterval> | undefined;

  const bounds = (height: number): Rect => {
    const size = { width: WIDTH, height };
    return { ...placeMenu(at, size, screen.getDisplayNearestPoint(at).workArea), ...size };
  };

  const close = (): void => {
    clearTimeout(late);
    clearInterval(stray);
    const w = win;
    win = null; // first: closing it fires blur
    if (w && !w.isDestroyed()) w.destroy();
  };

  const open = (): void => {
    close();
    at = screen.getCursorScreenPoint();
    const w = new BrowserWindow({
      ...bounds(FIRST_HEIGHT), // on the right monitor from the start: the size depends on its scale
      title: 'Mochi',
      type: 'toolbar', // not in Alt+Tab
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      webPreferences: { preload: o.preload, contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    win = w;
    w.setAlwaysOnTop(true, 'pop-up-menu');
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.on('blur', () => {
      if (win === w) close();
    });
    const failed = (why: string): void => {
      if (win !== w) return;
      o.log(`[menu] did not open: ${why}`);
      close();
      o.onFailed();
    };
    late = setTimeout(() => failed('the page took too long'), READY_TIMEOUT_MS);
    const loaded = o.devUrl ? w.loadURL(`${o.devUrl}/menu.html`) : w.loadFile(`${o.dir}/menu.html`);
    loaded.catch((err: unknown) => failed(err instanceof Error ? err.message : String(err)));
  };

  const show = (height: number): void => {
    const w = win;
    if (!w) return;
    clearTimeout(late);
    w.setBounds(bounds(height));
    if (w.isVisible()) return;
    w.show();
    w.focus();
    w.moveTop();
    // Windows may refuse the focus, and then no blur ever comes: it goes once the mouse is somewhere else.
    stray = setInterval(() => {
      if (win === w && !w.isFocused() && !inside(screen.getCursorScreenPoint(), w.getBounds())) close();
    }, STRAY_POLL_MS);
  };

  const raise = (): void => {
    if (win?.isVisible()) win.moveTop();
  };

  return { open, show, raise, close, current: () => win };
}
