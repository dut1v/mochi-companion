import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, resolveFromRoot } from './settings';

describe('settings', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'neko-'));
  });

  it('returns defaults when the file is missing', () => {
    expect(loadSettings(join(tmp, 'nope.json'))).toEqual(DEFAULT_SETTINGS);
  });
  it('deep-merges the ollama section', () => {
    writeFileSync(join(tmp, 's.json'), JSON.stringify({ ollama: { model: 'test-model' } }));
    const s = loadSettings(join(tmp, 's.json'));
    expect(s.ollama.model).toBe('test-model');
    expect(s.ollama.host).toBe('http://127.0.0.1:11434');
    expect(s.vrmPath).toBe('resources/models/sample.vrm');
  });
  it('falls back to defaults on invalid JSON', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    writeFileSync(join(tmp, 'bad.json'), '{oops');
    expect(loadSettings(join(tmp, 'bad.json'))).toEqual(DEFAULT_SETTINGS);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
  it('resolves relative paths from the root and keeps absolute ones', () => {
    expect(resolveFromRoot('C:\\root', 'resources\\a.vrm')).toBe('C:\\root\\resources\\a.vrm');
    expect(resolveFromRoot('C:\\root', 'D:\\models\\b.vrm')).toBe('D:\\models\\b.vrm');
  });
});