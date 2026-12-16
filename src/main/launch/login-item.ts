export const LOGIN_ITEM_NAME = 'Mochi';

/** Run-key entry: electron.exe plus the app folder as ONE argument (Electron quotes the path with spaces). */
export function loginItemSettings(execPath: string, appPath: string, openAtLogin: boolean): Electron.Settings {
  return { openAtLogin, path: execPath, args: [appPath], name: LOGIN_ITEM_NAME };
}

export function createAutostart(
  app: Pick<Electron.App, 'getLoginItemSettings' | 'setLoginItemSettings'>,
  execPath: string,
  appPath: string
): { get(): boolean; set(on: boolean): void } {
  return {
    // Live check on Electron 45 / Windows: for a Run value Electron wrote itself, openAtLogin stays false
    // while executableWillLaunchAtLogin is true (and launchItems lists it), so that is the field to read.
    get: () => {
      const q = loginItemSettings(execPath, appPath, false);
      return app.getLoginItemSettings({ path: q.path, args: q.args }).executableWillLaunchAtLogin === true;
    },
    set: (on) => app.setLoginItemSettings(loginItemSettings(execPath, appPath, on))
  };
}
