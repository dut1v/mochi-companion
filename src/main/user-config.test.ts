import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolveAppPaths, type AppPaths } from './app-paths';
import { ensureUserConfig, type ConfigFs } from './user-config';
import { loadSettings } from '../shared/settings';

const FACTORY = '{"userName":""}';
const CHARACTER = '# Mochi';

function paths(packaged: boolean): AppPaths {
  return resolveAppPaths({
    packaged,
    appPath: packaged ? 'C:\\M\\resources\\app.asar' : 'C:\\proj',
    resourcesPath: 'C:\\M\\resources',
    appData: 'C:\\A',
    localAppData: 'C:\\L'
  });
}

function fakeFs(files: Record<string, string>) {
  const map = new Map(Object.entries(files));
  const calls: string[] = [];
  const fs: ConfigFs = {
    exists: (p) => map.has(p),
    read: (p) => {
      const v = map.get(p);
      if (v === undefined) throw new Error(`ENOENT ${p}`);
      return v;
    },
    write: (p, text) => {
      calls.push(`write ${p}`);
      map.set(p, text);
    },
    mkdir: (p) => {
      calls.push(`mkdir ${p}`);
    }
  };
  return { fs, map, calls };
}

describe('ensureUserConfig', () => {
  it('packaged never reads the project config, even when it exists', () => {
    const p = paths(true);
    const { fs, map } = fakeFs({
      [`${p.appRoot}\\config\\settings.json`]: '{"userName":"dev"}',
      [`${p.appRoot}\\config\\settings.default.json`]: FACTORY,
      [`${p.appRoot}\\config\\personalities\\tsundere.md`]: CHARACTER
    });
    const r = ensureUserConfig(p, fs);
    expect(r).toEqual({ settings: 'factory', character: 'factory' });
    expect(map.get(p.settingsFile)).toBe(FACTORY);
    expect(map.get(p.characterFile)).toBe(CHARACTER);
  });

  it('dev migrates the project settings and character once', () => {
    const p = paths(false);
    const { fs, map } = fakeFs({
      'C:\\proj\\config\\settings.json': '{"userName":"dev"}',
      'C:\\proj\\config\\settings.default.json': FACTORY,
      'C:\\proj\\config\\personalities\\tsundere.md': '# My Mochi'
    });
    expect(ensureUserConfig(p, fs)).toEqual({ settings: 'migrated', character: 'migrated' });
    expect(map.get(p.settingsFile)).toBe('{"userName":"dev"}');
    expect(map.get(p.characterFile)).toBe('# My Mochi');
    map.set('C:\\proj\\config\\settings.json', '{"userName":"changed later"}');
    expect(ensureUserConfig(p, fs)).toEqual({ settings: 'existing', character: 'existing' });
    expect(map.get(p.settingsFile)).toBe('{"userName":"dev"}');
  });

  it('dev without a project settings.json gets the factory one', () => {
    const p = paths(false);
    const { fs, map } = fakeFs({
      'C:\\proj\\config\\settings.default.json': FACTORY,
      'C:\\proj\\config\\personalities\\tsundere.md': CHARACTER
    });
    expect(ensureUserConfig(p, fs)).toEqual({ settings: 'factory', character: 'migrated' });
    expect(map.get(p.settingsFile)).toBe(FACTORY);
  });

  it('never overwrites existing user files', () => {
    const p = paths(true);
    const { fs, calls } = fakeFs({
      [p.settingsFile]: '{"userName":"me"}',
      [p.characterFile]: '# mine',
      [`${p.appRoot}\\config\\settings.default.json`]: FACTORY,
      [`${p.appRoot}\\config\\personalities\\tsundere.md`]: CHARACTER
    });
    expect(ensureUserConfig(p, fs)).toEqual({ settings: 'existing', character: 'existing' });
    expect(calls.filter((c) => c.startsWith('write'))).toEqual([]);
  });

  it('creates the config folder before writing', () => {
    const p = paths(true);
    const { fs, calls } = fakeFs({
      [`${p.appRoot}\\config\\settings.default.json`]: FACTORY,
      [`${p.appRoot}\\config\\personalities\\tsundere.md`]: CHARACTER
    });
    ensureUserConfig(p, fs);
    expect(calls[0]).toBe(`mkdir ${p.configDir}`);
    expect(calls.slice(1).every((c) => c.startsWith('write'))).toBe(true);
  });
});

describe('config/settings.default.json', () => {
  it('the factory settings are clean', () => {
    const s = loadSettings('config/settings.default.json');
    expect(s.userName).toBe('');
    expect(s.events.chattiness).toBe('normal');
    expect(s.quiet.ignoreFullscreenApps).toEqual([]);
    expect(s.ollama.model).toBe('ornith-1.5:9b');
    expect(s.voice.whisperModel).toBe('small');
    expect(s.voice.mode).toBe('silent');
  });

  it('is a full settings file (every section written out)', () => {
    const raw = JSON.parse(readFileSync('config/settings.default.json', 'utf8')) as Record<string, unknown>;
    expect(Object.keys(raw).sort()).toEqual(['events', 'ollama', 'outfit', 'personality', 'quiet', 'tools', 'userName', 'voice']);
  });
});
