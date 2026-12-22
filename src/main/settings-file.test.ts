import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { saveSetting, saveSettings, withSetting, withSettings } from './settings-file';

describe('withSetting', () => {
  it('creates the section in a missing file', () =>
    expect(JSON.parse(withSetting(null, 'events', 'chattiness', 'quiet')!)).toEqual({ events: { chattiness: 'quiet' } }));
  it('keeps everything else and drops a BOM', () => {
    const out = withSetting('\uFEFF{"voice":{"hotkey":"F8"},"userName":"x"}', 'events', 'chattiness', 'chatty')!;
    expect(out.startsWith('{')).toBe(true);
    expect(out.endsWith('\n')).toBe(true);
    expect(JSON.parse(out)).toEqual({ voice: { hotkey: 'F8' }, userName: 'x', events: { chattiness: 'chatty' } });
  });
  it('adds a top-level setting an older file does not have', () => {
    const out = withSettings('{"vrmPath":"models/a.vrm","custom":1}', [{ path: ['userName'], value: 'Ann' }])!;
    expect(JSON.parse(out)).toEqual({ vrmPath: 'models/a.vrm', custom: 1, userName: 'Ann' });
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

describe('withSettings', () => {
  it('writes several fields at once and keeps everything else', () => {
    const raw = '\uFEFF{"x":{"keep":1},"ollama":{"model":"m"},"userName":"old","events":{"enabled":false}}';
    const out = withSettings(raw, [
      { path: ['userName'], value: 'Ann' },
      { path: ['events', 'chattiness'], value: 'quiet' },
      { path: ['events', 'longSessionHours'], value: 3 }
    ])!;
    expect(out.startsWith('{\n  "')).toBe(true);
    expect(out.endsWith('}\n')).toBe(true);
    expect(JSON.parse(out)).toEqual({
      x: { keep: 1 },
      ollama: { model: 'm' },
      userName: 'Ann',
      events: { enabled: false, chattiness: 'quiet', longSessionHours: 3 }
    });
  });
  it('refuses a file it cannot safely rewrite', () => {
    const c = [{ path: ['events', 'chattiness'] as [string, string], value: 'quiet' }];
    expect(withSettings('not json', c)).toBeNull();
    expect(withSettings('[]', c)).toBeNull();
    expect(withSettings('{"events":5}', c)).toBeNull();
  });
});

describe('saveSettings', () => {
  it('writes several fields in one atomic write', () => {
    const dir = mkdtempSync(join(tmpdir(), 'neko-ss-'));
    const p = join(dir, 'settings.json');
    writeFileSync(p, '{"voice":{"hotkey":"F8"}}');
    saveSettings(p, [
      { path: ['userName'], value: 'Ann' },
      { path: ['tools', 'enabled'], value: false }
    ]);
    expect(JSON.parse(readFileSync(p, 'utf8'))).toEqual({ voice: { hotkey: 'F8' }, userName: 'Ann', tools: { enabled: false } });
    expect(existsSync(p + '.tmp')).toBe(false);
  });
  it('throws and leaves a broken file alone', () => {
    const dir = mkdtempSync(join(tmpdir(), 'neko-ss-'));
    const p = join(dir, 'settings.json');
    writeFileSync(p, 'oops');
    expect(() => saveSettings(p, [{ path: ['userName'], value: 'A' }])).toThrow();
    expect(readFileSync(p, 'utf8')).toBe('oops');
  });
});
