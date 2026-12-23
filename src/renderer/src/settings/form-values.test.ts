import { describe, expect, it } from 'vitest';
import { appLabel, exeName, sameValue, withItem } from './form-values';

describe('appLabel', () => {
  it('shows a program without its extension, with a capital letter', () => {
    expect(appLabel('keepass.exe')).toBe('Keepass');
    expect(appLabel('KeePassXC.exe')).toBe('KeePassXC');
    expect(appLabel('mpc-hc64.EXE')).toBe('Mpc-hc64');
  });
  it('leaves anything else as it is', () => {
    expect(appLabel('.exe')).toBe('.exe');
    expect(appLabel('tool.scr')).toBe('Tool.scr');
  });
});

describe('exeName', () => {
  it('makes a file name of what people type', () => {
    expect(exeName('telegram')).toBe('telegram.exe');
    expect(exeName('  Telegram.exe ')).toBe('Telegram.exe');
    expect(exeName('"C:\\Program Files\\Tool\\Tool.exe"')).toBe('Tool.exe');
    expect(exeName('mpc-hc64.1')).toBe('mpc-hc64.1.exe');
    expect(exeName('saver.scr')).toBe('saver.scr');
  });
  it('nothing typed: nothing to add', () => {
    expect(exeName('  ')).toBe('');
    expect(exeName('C:\\')).toBe('');
  });
});

describe('withItem', () => {
  it('adds a new item at the end', () => {
    expect(withItem(['a.exe'], 'b.exe')).toEqual(['a.exe', 'b.exe']);
  });
  it('an item that is there in other letters, or an empty one, changes nothing', () => {
    const list = ['Zen.exe'];
    expect(withItem(list, 'zen.EXE')).toBe(list);
    expect(withItem(list, '  ')).toBe(list);
  });
});

describe('sameValue', () => {
  it('compares lists and records by what is in them', () => {
    expect(sameValue(['a'], ['a'])).toBe(true);
    expect(sameValue(['a'], ['b'])).toBe(false);
    expect(sameValue(['a'], ['a', 'b'])).toBe(false);
    expect(sameValue({ A: 'x' }, { A: 'x' })).toBe(true);
    expect(sameValue({ A: 'x' }, { B: 'x' })).toBe(false);
    expect(sameValue(2, 2)).toBe(true);
    expect(sameValue('', false)).toBe(false);
  });
});
