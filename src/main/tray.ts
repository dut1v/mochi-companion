import { nativeImage, Tray } from 'electron';
import { trayIconBitmap } from './tray-icon';

const ICON_SIZE = 32;

/** Minimal tray: a drawn icon that opens her menu. */
export function createTray(openMenu: () => void): Electron.Tray {
  const icon = nativeImage.createFromBitmap(trayIconBitmap(ICON_SIZE), { width: ICON_SIZE, height: ICON_SIZE });
  const tray = new Tray(icon);
  tray.setToolTip('Mochi');
  tray.on('click', openMenu);
  tray.on('right-click', openMenu);
  return tray;
}
