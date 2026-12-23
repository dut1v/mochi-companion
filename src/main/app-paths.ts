import { win32 } from 'node:path';

/** %APPDATA%\neko-companion: the data folder every Mochi (dev copy and installed) has always used. Holds her memory. */
export const USER_DATA_DIR_NAME = 'neko-companion';
/** %LOCALAPPDATA%\Mochi: the heavy parts the first-setup window downloads. */
export const DOWNLOADS_DIR_NAME = 'Mochi';

export interface AppPaths {
  packaged: boolean;
  /** app.getAppPath(): inside app.asar when packaged. */
  appRoot: string;
  /** Packaged: resourcesPath; dev: appRoot. models/, resources/sounds and helper/ resolve here. */
  contentRoot: string;
  userData: string;
  configDir: string;
  settingsFile: string;
  characterFile: string;
  /** The sheets of her built-in personalities: read-only, ship with the program. */
  personalitiesDir: string;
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
    personalitiesDir: win32.join(o.appPath, 'config', 'personalities'),
    downloadsDir: win32.join(o.localAppData, DOWNLOADS_DIR_NAME)
  };
}

/** Written into <downloads>\voice only after the voice helper's packages installed completely. */
export function voiceReadyMarker(downloadsDir: string): string {
  return win32.join(downloadsDir, 'voice', 'mochi-ready');
}

/** Written into <downloads>\whisper only after that Whisper model downloaded completely. */
export function whisperReadyMarker(downloadsDir: string, size: 'small' | 'medium'): string {
  return win32.join(downloadsDir, 'whisper', `mochi-${size}-ready`);
}
