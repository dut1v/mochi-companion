import { describe, expect, it } from 'vitest';
import type { SettingsForm } from '../../../shared/types';
import { addLine, diffForm, extraAppsToLines, linesToList, listToLines, parseExtraApps } from './form-text';

const form = (): SettingsForm => ({
  userName: 'Sam',
  outfit: 'vest',
  chattiness: 'normal',
  eventsEnabled: true,
  ignoreApps: ['a.exe', 'b.exe'],
  ignoreTitleWords: [],
  longSessionHours: 2,
  games: [],
  ignoreFullscreenApps: [],
  autoFullscreen: true,
  toolsEnabled: true,
  searchUrl: 'https://www.google.com/search?q=',
  extraApps: { Steam: 'C:\\S\\steam.exe' },
  autostart: false
});

describe('form-text', () => {
  it('lines and lists round-trip', () => {
    expect(linesToList('  a\r\n\nb ')).toEqual(['a', 'b']);
    expect(listToLines(['a', 'b'])).toBe('a\nb');
    expect(linesToList(listToLines(['a', 'b']))).toEqual(['a', 'b']);
    expect(linesToList('')).toEqual([]);
  });

  it('parses extra apps and reports bad lines', () => {
    expect(parseExtraApps('Steam = C:\\S\\steam.exe\nbroken\n = C:\\x.exe')).toEqual({
      apps: { Steam: 'C:\\S\\steam.exe' },
      badLines: [2, 3]
    });
  });

  it('keeps blank lines out of badLines but counts them in numbering', () => {
    expect(parseExtraApps('A = C:\\a.exe\r\n\r\nbad\r\n')).toEqual({ apps: { A: 'C:\\a.exe' }, badLines: [3] });
  });

  it('extraApps round-trip through lines', () => {
    const apps = { Steam: 'C:\\S\\steam.exe', Spotify: 'C:\\sp = x\\sp.exe' };
    expect(parseExtraApps(extraAppsToLines(apps))).toEqual({ apps, badLines: [] });
  });

  it('diffForm keeps only changed fields, comparing lists by value', () => {
    const before = form();
    expect(diffForm(before, form())).toEqual({});
    const after = { ...form(), userName: 'Kit', ignoreApps: ['a.exe', 'b.exe'], games: ['g.exe'], extraApps: { Steam: 'C:\\S\\steam.exe' } };
    expect(diffForm(before, after)).toEqual({ userName: 'Kit', games: ['g.exe'] });
    expect(diffForm(before, { ...form(), ignoreApps: ['b.exe', 'a.exe'] })).toEqual({ ignoreApps: ['b.exe', 'a.exe'] });
    expect(diffForm(before, { ...form(), extraApps: { Steam: 'C:\\other.exe' } })).toEqual({ extraApps: { Steam: 'C:\\other.exe' } });
    expect(diffForm(before, { ...form(), autostart: true, longSessionHours: 3 })).toEqual({ autostart: true, longSessionHours: 3 });
    expect(diffForm(before, { ...form(), outfit: 'dress' })).toEqual({ outfit: 'dress' });
  });

  it('addLine appends once', () => {
    expect(addLine('a.exe', 'b.exe')).toBe('a.exe\nb.exe');
    expect(addLine('a.exe\nB.exe\n', 'b.exe')).toBe('a.exe\nB.exe\n');
    expect(addLine('', 'b.exe')).toBe('b.exe');
    expect(addLine('a.exe\n', 'b.exe')).toBe('a.exe\nb.exe');
  });
});
