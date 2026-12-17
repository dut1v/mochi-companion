import { BrowserWindow } from 'electron';

export interface SetupWindowOptions {
  preload: string;
  /** Dev server origin (electron-vite); the page is `<devUrl>/setup.html`. */
  devUrl?: string;
  /** Built page, used when there is no devUrl. */
  file: string;
  icon?: Electron.NativeImage;
  /** The window is closing: a running download stops (it goes on at the next Start). */
  onClose?(): void;
}

export function createSetupWindow(opts: SetupWindowOptions): { open(): void; current(): BrowserWindow | null } {
  let win: BrowserWindow | null = null;

  const open = (): void => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      return;
    }
    const w = new BrowserWindow({
      width: 520,
      height: 560,
      resizable: false,
      maximizable: false,
      title: 'Mochi Setup',
      autoHideMenuBar: true,
      backgroundColor: '#faf7fb',
      show: false,
      icon: opts.icon,
      webPreferences: { preload: opts.preload, contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    win = w;
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.once('ready-to-show', () => {
      if (!w.isDestroyed()) w.show();
    });
    w.on('close', () => opts.onClose?.());
    w.on('closed', () => {
      if (win === w) win = null;
    });
    const loaded = opts.devUrl ? w.loadURL(`${opts.devUrl}/setup.html`) : w.loadFile(opts.file);
    loaded.catch((err: unknown) => console.log(`[setup] window failed to load: ${err instanceof Error ? err.message : String(err)}`));
  };

  return { open, current: () => (win && !win.isDestroyed() ? win : null) };
}
