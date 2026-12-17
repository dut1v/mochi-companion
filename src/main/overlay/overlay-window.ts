import { app, BrowserWindow, ipcMain, Menu, screen } from 'electron';
import { IPC } from '../../shared/ipc';
import type { Point, Settings } from '../../shared/types';
import { DragController } from './drag';
import { clampToWorkArea, defaultOverlayBounds, OVERLAY_SIZE } from './geometry';
import { createDebouncedSaver, loadWindowState, saveWindowState } from './window-state';
import { readVrmFile } from './vrm-file';

export interface OverlayOptions {
  preload: string;
  statePath: string;
  settings: Settings;
  /** Where a relative vrmPath resolves (app-paths contentRoot). */
  contentRoot: string;
  /** Context menu, rebuilt on every right-click (it includes Quit). */
  menu: () => Electron.MenuItemConstructorOptions[];
}

export function createOverlayWindow(opts: OverlayOptions): BrowserWindow {
  const saved = loadWindowState(opts.statePath);
  const primary = screen.getPrimaryDisplay().workArea;
  const start = saved
    ? { x: saved.x, y: saved.y, ...OVERLAY_SIZE }
    : defaultOverlayBounds(primary);
  const bounds = clampToWorkArea(
    start,
    screen.getAllDisplays().map((d) => d.workArea)
  );

  const win = new BrowserWindow({
    ...bounds,
    width: OVERLAY_SIZE.width,
    height: OVERLAY_SIZE.height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: { preload: opts.preload, contextIsolation: true, nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false }
  });
  win.setIgnoreMouseEvents(true, { forward: true });

  // The overlay must never navigate (a dropped file/link would replace the page and drop the preload bridge).
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // The custom drag moves the window via setPosition, which never enters the OS move loop, so
  // 'moved' does not fire for it on Windows: the drag handlers below schedule saves explicitly.
  const positionSaver = createDebouncedSaver(() => {
    if (win.isDestroyed()) return;
    const [x, y] = win.getPosition();
    try {
      saveWindowState(opts.statePath, { x, y });
    } catch (err) {
      console.error('[overlay] could not save window position:', err);
    }
  }, 500);
  win.on('moved', () => positionSaver.schedule());
  win.on('close', () => positionSaver.flush()); // window still alive here, so getPosition works
  win.on('closed', () => positionSaver.cancel());

  // Cursor broadcast for look-at; only sent when the cursor or window moved.
  let lastKey = '';
  const cursorTimer = setInterval(() => {
    if (win.isDestroyed() || win.webContents.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const b = win.getBounds();
    const key = `${cursor.x},${cursor.y},${b.x},${b.y},${b.width},${b.height}`;
    if (key === lastKey) return;
    lastKey = key;
    win.webContents.send(IPC.cursor, cursor, b);
  }, 33);
  win.on('closed', () => clearInterval(cursorTimer));
  // A (re)loaded renderer starts with no cursor and click-through: re-send the cursor on the next tick.
  win.webContents.on('did-finish-load', () => {
    lastKey = '';
    if (!win.isDestroyed()) win.setIgnoreMouseEvents(true, { forward: true });
  });

  win.webContents.on('console-message', (event) => {
    console.log(`[renderer:${event.level}] ${event.message}`);
  });

  ipcMain.handle(IPC.getVrm, () => readVrmFile(opts.contentRoot, opts.settings.vrmPath));
  ipcMain.on(IPC.setInteractive, (_e, on: boolean) => {
    if (!win.isDestroyed()) win.setIgnoreMouseEvents(!on, { forward: true });
  });
  // An always-on-top window is not reliably focused by renderer window.focus(); typing needs real focus.
  ipcMain.on(IPC.focusWindow, () => {
    if (!win.isDestroyed()) win.focus();
  });
  const drag = new DragController();
  ipcMain.on(IPC.dragDown, (_e, p: Point) => {
    if (win.isDestroyed()) return;
    const [x, y] = win.getPosition();
    drag.down(p, { x, y });
  });
  ipcMain.on(IPC.dragMove, (_e, p: Point) => {
    if (win.isDestroyed()) return;
    const pos = drag.move(p);
    if (pos) {
      win.setPosition(Math.round(pos.x), Math.round(pos.y));
      positionSaver.schedule();
    }
  });
  ipcMain.on(IPC.dragUp, (_e, p: Point) => {
    if (drag.up(p) === 'drag' && !win.isDestroyed()) {
      positionSaver.schedule();
      positionSaver.flush(); // save the final position right away
    } // 'click' is not handled yet
  });
  ipcMain.on(IPC.contextMenu, () => {
    Menu.buildFromTemplate(opts.menu()).popup({ window: win });
  });

  return win;
}
