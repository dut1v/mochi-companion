import { app, BrowserWindow, ipcMain, Menu, screen } from 'electron';
import { IPC } from '../../shared/ipc';
import type { Point, Settings } from '../../shared/types';
import { DragController } from './drag';
import { clampToWorkArea, defaultOverlayBounds, OVERLAY_SIZE } from './geometry';
import { loadWindowState, saveWindowState } from './window-state';
import { readVrmFile } from './vrm-file';

export interface OverlayOptions {
  preload: string;
  statePath: string;
  settings: Settings;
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
    webPreferences: { preload: opts.preload, contextIsolation: true, nodeIntegration: false }
  });
  win.setIgnoreMouseEvents(true, { forward: true });

  let saveTimer: NodeJS.Timeout | undefined;
  win.on('moved', () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (win.isDestroyed()) return;
      const [x, y] = win.getPosition();
      saveWindowState(opts.statePath, { x, y });
    }, 500);
  });
  win.on('closed', () => clearTimeout(saveTimer));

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

  win.webContents.on('console-message', (event) => {
    console.log(`[renderer:${event.level}] ${event.message}`);
  });

  ipcMain.handle(IPC.getVrm, () => readVrmFile(app.getAppPath(), opts.settings.vrmPath));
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
    if (pos) win.setPosition(Math.round(pos.x), Math.round(pos.y));
  });
  ipcMain.on(IPC.dragUp, (_e, p: Point) => {
    drag.up(p); // 'click' is not handled yet
  });
  ipcMain.on(IPC.contextMenu, () => {
    Menu.buildFromTemplate([{ label: 'Quit', click: () => app.quit() }]).popup({ window: win });
  });

  return win;
}
