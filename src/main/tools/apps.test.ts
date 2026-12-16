import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ shell: { openPath: vi.fn() } }));

import { createAppLauncher, findApp, normalizeAppName, openAppTool, parseStartApps, type AppLauncher, type StartApp } from './apps';

const ctx = { signal: new AbortController().signal, now: () => 0 };
const notepad = { name: 'Блокнот', appId: 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App' };
const calc = { name: 'Калькулятор', appId: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' };

function fakeLauncher(apps: StartApp[]) {
  const launch = vi.fn().mockResolvedValue(undefined);
  const launcher: AppLauncher = { list: async () => apps, launch };
  return { launcher, launch };
}

describe('normalizeAppName', () => {
  it('lowercases and keeps letters and digits, Cyrillic too', () => {
    expect(normalizeAppName(' Диспетчер-Задач 2! ')).toBe('диспетчерзадач2');
  });
});

describe('findApp', () => {
  it('finds UWP apps by alias or app id', () => {
    const apps = [notepad, calc];
    expect(findApp('Notepad', apps)).toEqual({ match: apps[0] });
    expect(findApp('calc', apps)).toEqual({ match: apps[1] });
    expect(findApp('блокнот', apps)).toEqual({ match: apps[0] });
  });
  it('short queries do not fuzzy-match (prefix and contains need 3+ characters), exact ones still do', () => {
    const apps = [{ name: 'Visual Studio', appId: 'vs.app' }, { name: 'VS', appId: 'x.vs' }, { name: 'Zoom', appId: 'zoom!App' }];
    expect(findApp('v', apps)).toEqual({ suggestions: ['Visual Studio', 'VS'] });
    expect(findApp('oo', apps)).toEqual({ suggestions: [] });
    expect(findApp('vs', apps)).toEqual({ match: apps[1] });
    expect(findApp('zoo', apps)).toEqual({ match: apps[2] });
  });
  it('prefers exact names, then prefixes', () => {
    const apps = [{ name: 'Steam VR', appId: 'a' }, { name: 'Steam', appId: 'b' }, { name: 'Steamy', appId: 'c' }];
    expect(findApp('steam', apps)).toEqual({ match: apps[1] });
    expect(findApp('steamy', apps)).toEqual({ match: apps[2] });
    expect(findApp('steam v', apps)).toEqual({ match: apps[0] });
  });
  it('matches a query inside a name, ties by list order', () => {
    const apps = [{ name: 'My Great Tool', appId: 'a' }, { name: 'Other Great Thing', appId: 'b' }];
    expect(findApp('great', apps)).toEqual({ match: apps[0] });
  });
  it('suggests close names when nothing matches', () => {
    const apps = [{ name: 'Discord', appId: 'd' }, { name: 'Disk Cleanup', appId: 'e' }, { name: 'Disney+', appId: 'f' }, { name: 'Dishonored', appId: 'g' }, { name: 'Zoom', appId: 'z' }];
    const r = findApp('Discx', apps);
    expect(r).toEqual({ suggestions: ['Discord', 'Disk Cleanup', 'Disney+'] });
    expect(findApp('qqq', apps)).toEqual({ suggestions: [] });
    expect(findApp('!!!', apps)).toEqual({ suggestions: [] });
  });
});

describe('parseStartApps', () => {
  it('parses Get-StartApps JSON (one object or an array)', () => {
    expect(parseStartApps('[{"Name":"A","AppID":"a"},{"Name":"B","AppID":"b"}]')).toEqual([{ name: 'A', appId: 'a' }, { name: 'B', appId: 'b' }]);
    expect(parseStartApps('{"Name":"A","AppID":"a"}')).toEqual([{ name: 'A', appId: 'a' }]);
    expect(parseStartApps('\uFEFF[{"Name":"A","AppID":"a"},{"Name":1},null]')).toEqual([{ name: 'A', appId: 'a' }]);
    expect(parseStartApps('  ')).toEqual([]);
    expect(() => parseStartApps('not json')).toThrow();
  });
});

describe('open_app', () => {
  it('refuses paths and commands without launching', async () => {
    const { launcher, launch } = fakeLauncher([notepad]);
    const tool = openAppTool(launcher);
    for (const name of ['C:\\Windows\\System32\\cmd.exe', 'cmd /c del', '..\\x', 'ms-settings:privacy']) {
      const r = await tool.run({ name }, ctx);
      expect(r, name).toEqual({ ok: false, text: 'Only app names from the Start menu.', followUp: true });
    }
    expect(launch).not.toHaveBeenCalled();
  });
  it('does not launch when the turn was aborted', async () => {
    const { launcher, launch } = fakeLauncher([notepad]);
    const ac = new AbortController();
    ac.abort();
    const r = await openAppTool(launcher).run({ name: 'notepad' }, { signal: ac.signal, now: () => 0 });
    expect(r).toEqual({ ok: false, text: 'Cancelled.', followUp: false });
    expect(launch).not.toHaveBeenCalled();
  });
  it('opens a found app', async () => {
    const { launcher, launch } = fakeLauncher([notepad]);
    const r = await openAppTool(launcher).run({ name: 'notepad' }, ctx);
    expect(r).toEqual({ ok: true, text: 'Opened Блокнот.', followUp: false });
    expect(launch).toHaveBeenCalledWith(notepad);
  });
  it('reports what it could not find, with suggestions when there are any', async () => {
    const { launcher, launch } = fakeLauncher([{ name: 'Discord', appId: 'd' }]);
    const tool = openAppTool(launcher);
    expect(await tool.run({ name: 'Discx' }, ctx)).toEqual({ ok: false, text: 'No app called Discx. Close: Discord. If it is a website, use open_url.', followUp: true });
    expect(await tool.run({ name: 'Qux' }, ctx)).toEqual({ ok: false, text: 'No app called Qux. If it is a website, use open_url.', followUp: true });
    expect(launch).not.toHaveBeenCalled();
  });
});

describe('createAppLauncher', () => {
  const json = '[{"Name":"Блокнот","AppID":"Microsoft.WindowsNotepad_8wekyb3d8bbwe!App"}]';
  function make(run: () => Promise<string>, extra: Record<string, string> = {}, t = { now: 0 }) {
    const log = vi.fn();
    const openPath = vi.fn().mockResolvedValue('');
    const child = { unref: vi.fn(), on: vi.fn() };
    const spawn = vi.fn().mockReturnValue(child);
    const runPs = vi.fn(run);
    const launcher = createAppLauncher(extra, log, { runPowerShell: runPs, openPath, spawn, now: () => t.now });
    return { launcher, log, openPath, spawn, runPs, child, t };
  }
  it('lists Start apps plus extra apps and caches for 10 minutes', async () => {
    const { launcher, runPs, t } = make(async () => json, { Foo: 'C:\\Foo\\foo.exe' });
    expect(await launcher.list()).toEqual([
      { name: 'Блокнот', appId: 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App' },
      { name: 'Foo', appId: 'C:\\Foo\\foo.exe' },
    ]);
    t.now = 9 * 60_000;
    await launcher.list();
    expect(runPs).toHaveBeenCalledTimes(1);
    t.now = 11 * 60_000;
    await launcher.list();
    expect(runPs).toHaveBeenCalledTimes(2);
  });
  it('falls back to extra apps, does not cache a failure, and logs once', async () => {
    let calls = 0;
    const { launcher, log, runPs } = make(async () => { calls++; throw new Error('boom'); }, { Foo: 'C:\\Foo\\foo.exe' });
    expect(await launcher.list()).toEqual([{ name: 'Foo', appId: 'C:\\Foo\\foo.exe' }]);
    expect(await launcher.list()).toEqual([{ name: 'Foo', appId: 'C:\\Foo\\foo.exe' }]);
    expect(runPs).toHaveBeenCalledTimes(2);
    expect(calls).toBe(2);
    expect(log).toHaveBeenCalledTimes(1);
  });
  it('uses and caches a success that follows a failure', async () => {
    let fail = true;
    const { launcher, runPs } = make(async () => { if (fail) throw new Error('boom'); return json; });
    expect(await launcher.list()).toEqual([]);
    fail = false;
    expect(await launcher.list()).toHaveLength(1);
    await launcher.list();
    expect(runPs).toHaveBeenCalledTimes(2);
  });
  it('launches extra apps with openPath and Start apps via explorer without a shell', async () => {
    const { launcher, openPath, spawn, child } = make(async () => json, { Foo: 'C:\\Foo\\foo.exe' });
    const apps = await launcher.list();
    await launcher.launch(apps[1]);
    expect(openPath).toHaveBeenCalledWith('C:\\Foo\\foo.exe');
    expect(spawn).not.toHaveBeenCalled();
    await launcher.launch(apps[0]);
    expect(spawn).toHaveBeenCalledWith('explorer.exe', ['shell:AppsFolder\\Microsoft.WindowsNotepad_8wekyb3d8bbwe!App'], { detached: true, windowsHide: true, stdio: 'ignore' });
    expect(child.unref).toHaveBeenCalled();
  });
  it('throws when openPath reports an error', async () => {
    const { launcher, openPath } = make(async () => json, { Foo: 'C:\\Foo\\foo.exe' });
    openPath.mockResolvedValue('The system cannot find the file');
    const apps = await launcher.list();
    await expect(launcher.launch(apps[1])).rejects.toThrow('The system cannot find the file');
  });
});
