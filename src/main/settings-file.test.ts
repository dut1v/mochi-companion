import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { saveSetting, withSetting } from './settings-file';

describe('withSetting', () => {
  it('creates the section in a missing file', () =>
    expect(JSON.parse(withSetting(null, 'events', 'chattiness', 'quiet')!)).toEqual({ events: { chattiness: 'quiet' } }));
  it('keeps everything else and drops a BOM', () => {
    const out = withSetting('\uFEFF{"voice":{"hotkey":"F8"},"userName":"x"}', 'events', 'chattiness', 'chatty')!;
    expect(out.startsWith('{')).toBe(true);
    expect(out.endsWith('\n')).toBe(true);
    expect(JSON.parse(out)).toEqual({ voice: { hotkey: 'F8' }, userName: 'x', events: { chattiness: 'chatty' } });
  });
  it('refuses files it does not understand', () => {
    expect(withSetting('not json', 'events', 'chattiness', 'quiet')).toBeNull();
    expect(withSetting('[]', 'events', 'chattiness', 'quiet')).toBeNull();
    expect(withSetting('{"events":"x"}', 'events', 'chattiness', 'quiet')).toBeNull();
  });
});

describe('saveSetting', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'neko-sf-'));
  });
  it('writes through a temp file', () => {
    const p = join(tmp, 'settings.json');
    writeFileSync(p, '{"voice":{"hotkey":"`"}}');
    saveSetting(p, 'events', 'chattiness', 'quiet');
    expect(JSON.parse(readFileSync(p, 'utf8'))).toEqual({ voice: { hotkey: '`' }, events: { chattiness: 'quiet' } });
    expect(existsSync(p + '.tmp')).toBe(false);
  });
  it('creates a missing file', () => {
    const p = join(tmp, 'new.json');
    saveSetting(p, 'voice', 'hotkey', 'F8');
    expect(JSON.parse(readFileSync(p, 'utf8'))).toEqual({ voice: { hotkey: 'F8' } });
  });
  it('throws on a broken file and leaves it untouched', () => {
    const p = join(tmp, 'settings.json');
    writeFileSync(p, 'oops');
    expect(() => saveSetting(p, 'events', 'chattiness', 'quiet')).toThrow();
    expect(readFileSync(p, 'utf8')).toBe('oops');
    expect(existsSync(p + '.tmp')).toBe(false);
  });
});
