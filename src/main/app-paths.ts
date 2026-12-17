import { win32 } from 'node:path';

/** %APPDATA%\neko-companion: the data folder every Mochi (dev copy and installed) has always used. Holds her memory. */
export const USER_DATA_DIR_NAME = 'neko-companion';
/** %LOCALAPPDATA%\Mochi: the heavy parts the first-setup window downloads. */
export const DOWNLOADS_DIR_NAME = 'Mochi';

export interface AppPaths {
  packaged: boolean;
  /** app.getAppPath(): inside app.asar when packaged. */
  appRoot: string;
  /** Packaged: resourcesPath; dev: appRoot. Relative vrmPath, resources/sounds and helper/ resolve here. */
  contentRoot: string;
  userData: string;
  configDir: string;
  settingsFile: string;
  characterFile: string;
  /** Read-only, ships with the program. */
  eventLinesFile: string;
  downloadsDir: string;
}

/** Every path Mochi uses, in one place. Windows paths, whatever machine the tests run on. */
export function resolveAppPaths(o: {
  packaged: boolean;
  appPath: string;
  resourcesPath: string;
  appData: string;
  localAppData: string;
}): AppPaths {
  const userData = win32.join(o.appData, USER_DATA_DIR_NAME);
  const configDir = win32.join(userData, 'config');
  return {
    packaged: o.packaged,
    appRoot: o.appPath,
    contentRoot: o.packaged ? o.resourcesPath : o.appPath,
    userData,
    configDir,
    settingsFile: win32.join(configDir, 'settings.json'),
    characterFile: win32.join(configDir, 'character.md'),
    eventLinesFile: win32.join(o.appPath, 'config', 'event-lines.json'),
    downloadsDir: win32.join(o.localAppData, DOWNLOADS_DIR_NAME)
  };
}
