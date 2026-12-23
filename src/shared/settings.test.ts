import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, cleanList, isChattiness, isExtraAppPath, isLongSessionHours, loadSettings } from './settings';

describe('settings', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'neko-'));
  });

  it('mode defaults to silent; sounds and speech are kept; junk falls back to silent', () => {
    const load = (json: string) => {
      writeFileSync(join(tmp, 'm.json'), json);
      return loadSettings(join(tmp, 'm.json'));
    };
    expect(DEFAULT_SETTINGS.voice.mode).toBe('silent');
    expect(load('{"voice":{"mode":"sounds"}}').voice.mode).toBe('sounds');
    expect(load('{"voice":{"mode":"speech"}}').voice.mode).toBe('speech');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(load('{"voice":{"mode":"loud"}}').voice.mode).toBe('silent');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
  it('a settings file of a version with the 3D body still loads', () => {
    writeFileSync(join(tmp, 'b.json'), '{"body":"vrm","vrmPath":"models/a.vrm","userName":"x"}');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(loadSettings(join(tmp, 'b.json'))).toMatchObject({ ...DEFAULT_SETTINGS, userName: 'x' });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    expect(DEFAULT_SETTINGS).not.toHaveProperty('body');
    expect(DEFAULT_SETTINGS).not.toHaveProperty('vrmPath');
  });
  it('she is a tsundere unless told otherwise; an unknown personality falls back to it', () => {
    const load = (json: string) => {
      writeFileSync(join(tmp, 'p.json'), json);
      return loadSettings(join(tmp, 'p.json')).personality;
    };
    expect(load('{"personality":"kuudere"}')).toBe('kuudere');
    expect(load('{"personality":"own"}')).toBe('own');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(load('{}')).toBe('tsundere');
    expect(warn).not.toHaveBeenCalled();
    expect(load('{"personality":"yandere"}')).toBe('tsundere');
    expect(load('{"personality":["own"]}')).toBe('tsundere');
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
  it('she wears the vest unless told otherwise; an unknown outfit falls back to it', () => {
    const load = (json: string) => {
      writeFileSync(join(tmp, 'o.json'), json);
      return loadSettings(join(tmp, 'o.json')).outfit;
    };
    expect(DEFAULT_SETTINGS.outfit).toBe('vest');
    expect(load('{"outfit":"dress"}')).toBe('dress');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(load('{}')).toBe('vest');
    expect(warn).not.toHaveBeenCalled();
    expect(load('{"outfit":"kimono"}')).toBe('vest');
    expect(load('{"outfit":["dress"]}')).toBe('vest');
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
  it('the push-to-talk key defaults to backtick', () => {
    expect(DEFAULT_SETTINGS.voice.hotkey).toBe('`');
  });
  it('returns defaults when the file is missing', () => {
    expect(loadSettings(join(tmp, 'nope.json'))).toEqual(DEFAULT_SETTINGS);
  });
  it('deep-merges the ollama section', () => {
    writeFileSync(join(tmp, 's.json'), JSON.stringify({ ollama: { model: 'test-model' } }));
    const s = loadSettings(join(tmp, 's.json'));
    expect(s.ollama.model).toBe('test-model');
    expect(s.ollama.host).toBe('http://127.0.0.1:11434');
  });
  it('fills voice defaults when the file has no voice section', () => {
    writeFileSync(join(tmp, 's.json'), JSON.stringify({ ollama: { model: 'x' } }));
    expect(loadSettings(join(tmp, 's.json')).voice).toEqual(DEFAULT_SETTINGS.voice);
  });
  it('merges a partial voice section', () => {
    writeFileSync(join(tmp, 's.json'), JSON.stringify({ voice: { voice: 'af_bella' } }));
    const s = loadSettings(join(tmp, 's.json'));
    expect(s.voice.voice).toBe('af_bella');
    expect(s.voice.port).toBe(8765);
  });
  it('reads a file that starts with a UTF-8 BOM', () => {
    writeFileSync(join(tmp, 's.json'), '\uFEFF' + '{"ollama":{"model":"x"}}');
    expect(loadSettings(join(tmp, 's.json')).ollama.model).toBe('x');
  });
  it('falls back to defaults on invalid JSON', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    writeFileSync(join(tmp, 'bad.json'), '{oops');
    expect(loadSettings(join(tmp, 'bad.json'))).toEqual(DEFAULT_SETTINGS);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
  const load = (json: string) => {
    writeFileSync(join(tmp, 'e.json'), json);
    return loadSettings(join(tmp, 'e.json'));
  };
  it('events and quiet sections have defaults', () => {
    expect(DEFAULT_SETTINGS.events.chattiness).toBe('normal');
    expect(DEFAULT_SETTINGS.events.ignoreApps).toContain('KeePassXC.exe');
    expect(DEFAULT_SETTINGS.events.ignoreTitleWords).toContain('InPrivate');
    expect(DEFAULT_SETTINGS.quiet).toEqual({ autoFullscreen: true, games: [], ignoreFullscreenApps: [] });
  });
  it('partial sections merge with defaults', () => {
    const s = load('{"events":{"chattiness":"chatty"},"quiet":{"games":["eldenring.exe"]}}');
    expect(s.events.chattiness).toBe('chatty');
    expect(s.events.enabled).toBe(true);
    expect(s.quiet).toEqual({ autoFullscreen: true, games: ['eldenring.exe'], ignoreFullscreenApps: [] });
  });
  it('bad values fall back with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = load(
      '{"events":{"chattiness":"loud","ignoreApps":"KeePass.exe","longSessionHours":100},"quiet":{"autoFullscreen":"yes","games":[1,"a.exe"]}}'
    );
    expect(s.events.chattiness).toBe('normal');
    expect(s.events.ignoreApps).toEqual(DEFAULT_SETTINGS.events.ignoreApps);
    expect(s.events.longSessionHours).toBe(2);
    expect(s.quiet.autoFullscreen).toBe(true);
    expect(s.quiet.games).toEqual(['a.exe']);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
  it('quiet.ignoreFullscreenApps loads, and bad values fall back', () => {
    expect(load('{"quiet":{"ignoreFullscreenApps":["zen.exe"]}}').quiet.ignoreFullscreenApps).toEqual(['zen.exe']);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(load('{"quiet":{"ignoreFullscreenApps":"zen.exe"}}').quiet.ignoreFullscreenApps).toEqual([]);
    warn.mockRestore();
  });
  it('list entries are trimmed and empty ones dropped', () => {
    const s = load('{"events":{"ignoreApps":[" KeePassXC.exe ","  "]},"quiet":{"games":[" a.exe"],"ignoreFullscreenApps":["zen.exe ",""]}}');
    expect(s.events.ignoreApps).toEqual(['KeePassXC.exe']);
    expect(s.quiet.games).toEqual(['a.exe']);
    expect(s.quiet.ignoreFullscreenApps).toEqual(['zen.exe']);
  });
  it('a section that is not an object is replaced by defaults', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = load('{"voice":"x","events":[],"ollama":null}');
    expect(s.voice.mode).toBe('silent');
    expect(s.events).toEqual(DEFAULT_SETTINGS.events);
    expect(s.ollama.host).toBe('http://127.0.0.1:11434');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
  it('tools settings default and validate', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const def = { enabled: true, searchUrl: 'https://www.google.com/search?q=', extraApps: {} };
    expect(DEFAULT_SETTINGS.tools).toEqual(def);
    expect(load('{}').tools).toEqual(def);
    expect(load('{"tools":"x"}').tools).toEqual(def);
    expect(load('{"tools":{"enabled":false}}').tools.enabled).toBe(false);
    expect(load('{"tools":{"enabled":"no"}}').tools.enabled).toBe(true);
    expect(load('{"tools":{"searchUrl":"javascript:x"}}').tools.searchUrl).toBe(def.searchUrl);
    expect(load('{"tools":{"searchUrl":"file:///c:/x"}}').tools.searchUrl).toBe(def.searchUrl);
    expect(load('{"tools":{"searchUrl":"https://duckduckgo.com/?q="}}').tools.searchUrl).toBe('https://duckduckgo.com/?q=');
    warn.mockRestore();
  });
  it('tools.extraApps keeps only absolute .exe and .lnk paths', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const apps = load(
      JSON.stringify({
        tools: {
          extraApps: {
            Game: 'C:\\Games\\game.EXE',
            Link: 'D:\\x\\y.lnk',
            Num: 5,
            Bat: 'C:\\x\\run.bat',
            Rel: 'game.exe',
            Rel2: '..\\game.exe',
            Url: 'https://example.com/a.exe',
            Empty: '',
            '': 'C:\\a.exe'
          }
        }
      })
    ).tools.extraApps;
    expect(apps).toEqual({ Game: 'C:\\Games\\game.EXE', Link: 'D:\\x\\y.lnk' });
    expect(load('{"tools":{"extraApps":["a"]}}').tools.extraApps).toEqual({});
    warn.mockRestore();
  });
});
describe('shared rules', () => {
  it('isChattiness', () => {
    expect(isChattiness('quiet')).toBe(true);
    expect(isChattiness('loud')).toBe(false);
    expect(isChattiness(1)).toBe(false);
  });
  it('isLongSessionHours', () => {
    expect([0.5, 2, 12].every(isLongSessionHours)).toBe(true);
    expect([0.4, 13, NaN, Infinity, '2', null].some(isLongSessionHours)).toBe(false);
  });
  it('isExtraAppPath', () => {
    expect(isExtraAppPath('C:\\S\\steam.exe')).toBe(true);
    expect(isExtraAppPath('D:/x/y.LNK')).toBe(true);
    expect(isExtraAppPath('\\\\srv\\share\\a.exe')).toBe(true);
    expect(isExtraAppPath('steam.exe')).toBe(false);
    expect(isExtraAppPath('C:\\S\\steam.bat')).toBe(false);
    expect(isExtraAppPath(5)).toBe(false);
  });
  it('cleanList trims, drops empties and case-insensitive repeats', () => {
    expect(cleanList([' a ', '', 'A', 'b', '  ', 'B '])).toEqual(['a', 'b']);
  });
});
