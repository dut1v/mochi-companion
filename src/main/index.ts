import { app } from 'electron';
import { join } from 'node:path';
import { loadSettings } from '../shared/settings';
import { createOverlayWindow } from './overlay/overlay-window';

app.whenReady().then(() => {
  const settings = loadSettings(join(app.getAppPath(), 'config', 'settings.json'));
  const win = createOverlayWindow({
    preload: join(__dirname, '../preload/index.js'),
    statePath: join(app.getPath('userData'), 'window-state.json'),
    settings
  });
  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'));
  }
});

app.on('window-all-closed', () => app.quit());
