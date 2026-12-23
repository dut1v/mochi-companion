import { BrowserWindow } from 'electron';

export interface PageWindowOptions {
  /** The page's file name, e.g. settings.html. */
  page: string;
  title: string;
  width: number;
  height: number;
  minWidth: number;
  preload: string;
  /** Dev server origin (electron-vite); the page is `<devUrl>/<page>`. */
  devUrl?: string;
  /** The folder of the built pages, used when there is no devUrl. */
  dir: string;
  icon?: Electron.NativeImage;
}

/** A normal window with one of the app's own pages. None until it is opened; opening it again brings the same one to the front. */
export function createPageWindow(opts: PageWindowOptions): { open(): void; current(): BrowserWindow | null } {
  let win: BrowserWindow | null = null;

  const open = (): void => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      return;
    }
    const w = new BrowserWindow({
      width: opts.width,
      height: opts.height,
      minWidth: opts.minWidth,
      title: opts.title,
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
    w.on('closed', () => {
      if (win === w) win = null;
    });
    const loaded = opts.devUrl ? w.loadURL(`${opts.devUrl}/${opts.page}`) : w.loadFile(`${opts.dir}/${opts.page}`);
    loaded.catch((err: unknown) => console.log(`[app] ${opts.page} failed to load: ${err instanceof Error ? err.message : String(err)}`));
  };

  return { open, current: () => (win && !win.isDestroyed() ? win : null) };
}
