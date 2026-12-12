import { Menu, nativeImage, Tray } from 'electron';
import { trayIconBitmap } from './tray-icon';

const ICON_SIZE = 32;

/** Minimal tray: a drawn icon; the menu is rebuilt on every click because its state changes. */
export function createTray(menu: () => Electron.MenuItemConstructorOptions[]): Electron.Tray {
  const icon = nativeImage.createFromBitmap(trayIconBitmap(ICON_SIZE), { width: ICON_SIZE, height: ICON_SIZE });
  const tray = new Tray(icon);
  tray.setToolTip('Mochi');
  const pop = (): void => tray.popUpContextMenu(Menu.buildFromTemplate(menu()));
  tray.on('click', pop);
  tray.on('right-click', pop);
  return tray;
}
