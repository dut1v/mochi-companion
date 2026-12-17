import { describe, expect, it } from 'vitest';
import { createAutostart, loginItemSettings } from './login-item';

describe('login item', () => {
  it('loginItemSettings passes the app folder as one argument', () => {
    expect(loginItemSettings('C:\\e\\electron.exe', 'C:\\claude works\\neko', true)).toEqual({
      openAtLogin: true,
      path: 'C:\\e\\electron.exe',
      args: ['C:\\claude works\\neko'],
      name: 'Mochi'
    });
  });

  it('the installed program starts with no argument (null app folder)', () => {
    expect(loginItemSettings('C:\\M\\Mochi.exe', null, true)).toEqual({
      openAtLogin: true,
      path: 'C:\\M\\Mochi.exe',
      args: [],
      name: 'Mochi'
    });
  });

  it('createAutostart reads and writes through the app', () => {
    const calls: unknown[] = [];
    const queries: unknown[] = [];
    let registered = false;
    const app = {
      getLoginItemSettings: (q?: unknown) => {
        queries.push(q);
        // Real Electron on Windows: openAtLogin stays false for a value it wrote itself,
        // executableWillLaunchAtLogin is the one that turns true (live check).
        return { openAtLogin: false, executableWillLaunchAtLogin: registered, launchItems: [] };
      },
      setLoginItemSettings: (s: Electron.Settings) => {
        calls.push(s);
        registered = !!s.openAtLogin;
      }
    };
    const auto = createAutostart(app as never, 'C:\\e\\electron.exe', 'C:\\claude works\\neko');
    expect(auto.get()).toBe(false);
    auto.set(true);
    expect(auto.get()).toBe(true);
    auto.set(false);
    expect(auto.get()).toBe(false);
    expect(calls).toEqual([
      { openAtLogin: true, path: 'C:\\e\\electron.exe', args: ['C:\\claude works\\neko'], name: 'Mochi' },
      { openAtLogin: false, path: 'C:\\e\\electron.exe', args: ['C:\\claude works\\neko'], name: 'Mochi' }
    ]);
    expect(queries[0]).toEqual({ path: 'C:\\e\\electron.exe', args: ['C:\\claude works\\neko'] });
  });
});
