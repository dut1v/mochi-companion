import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared/settings';
import { FIELD_PATHS, RESTART_FIELDS, formOf, validatePatch } from './settings-patch';

describe('validatePatch', () => {
  it('accepts a valid patch and normalizes it', () => {
    const r = validatePatch(
      {
        userName: '  Ann ',
        ignoreApps: [' a.exe ', '', 'A.exe', 'b.exe'],
        searchUrl: 'https://duck.example/?q=',
        chattiness: 'chatty',
        outfit: 'dress',
        longSessionHours: 3,
        autostart: true
      }
    );
    expect(r).toEqual({
      ok: true,
      patch: {
        userName: 'Ann',
        ignoreApps: ['a.exe', 'b.exe'],
        searchUrl: 'https://duck.example/?q=',
        chattiness: 'chatty',
        outfit: 'dress',
        longSessionHours: 3,
        autostart: true
      }
    });
  });
  it.each([
    ['userName', 5, 'Up to 40 characters, no line breaks.'],
    ['userName', 'x'.repeat(41), 'Up to 40 characters, no line breaks.'],
    ['userName', 'a\nb', 'Up to 40 characters, no line breaks.'],
    ['chattiness', 'loud', 'Pick Rarely, Sometimes or Often.'],
    ['outfit', 'kimono', 'Pick one of her outfits.'],
    ['outfit', 1, 'Pick one of her outfits.'],
    ['personality', 'yandere', 'Pick one of her personalities.'],
    ['eventsEnabled', 'yes', 'Must be on or off.'],
    ['autoFullscreen', 1, 'Must be on or off.'],
    ['toolsEnabled', null, 'Must be on or off.'],
    ['autostart', 'on', 'Must be on or off.'],
    ['ignoreApps', 'a.exe', 'Up to 100 lines of up to 100 characters.'],
    ['games', [1], 'Up to 100 lines of up to 100 characters.'],
    ['ignoreTitleWords', Array.from({ length: 101 }, (_, i) => `w${i}`), 'Up to 100 lines of up to 100 characters.'],
    ['ignoreFullscreenApps', ['x'.repeat(101)], 'Up to 100 lines of up to 100 characters.'],
    ['longSessionHours', 13, 'From 0.5 to 12 hours.'],
    ['searchUrl', 'ftp://x', 'Must be an http(s) address.'],
    ['extraApps', [], 'Each line: Name = C:\\full\\path\\app.exe (or .lnk).'],
    ['extraApps', { A: 'steam.exe' }, 'Each line: Name = C:\\full\\path\\app.exe (or .lnk).'],
    ['extraApps', { '  ': 'C:\\a.exe' }, 'Each line: Name = C:\\full\\path\\app.exe (or .lnk).'],
    ['extraApps', { ['n'.repeat(41)]: 'C:\\a.exe' }, 'Each line: Name = C:\\full\\path\\app.exe (or .lnk).']
  ])('rejects %s = %j', (field, value, message) => {
    expect(validatePatch({ [field]: value })).toEqual({ ok: false, errors: { [field]: message } });
  });
  it('drops the 3D body of older versions like any unknown key', () => {
    expect(validatePatch({ body: 'vrm', vrmPath: 'models/a.vrm', userName: 'A' })).toEqual({ ok: true, patch: { userName: 'A' } });
  });
  it('drops unknown keys and rejects a non-object', () => {
    expect(validatePatch({ nope: 1, userName: 'A' })).toEqual({ ok: true, patch: { userName: 'A' } });
    expect(validatePatch(null)).toEqual({ ok: false, errors: {} });
    expect(validatePatch([])).toEqual({ ok: false, errors: {} });
    expect(validatePatch('x')).toEqual({ ok: false, errors: {} });
  });
  it('trims extra app names', () => {
    expect(validatePatch({ extraApps: { ' Steam ': 'C:\\S\\steam.exe' } })).toEqual({
      ok: true,
      patch: { extraApps: { Steam: 'C:\\S\\steam.exe' } }
    });
  });
});

describe('formOf', () => {
  it('mirrors the live settings without sharing arrays', () => {
    const f = formOf(DEFAULT_SETTINGS, true);
    expect(f).toMatchObject({
      userName: '',
      outfit: 'vest',
      personality: 'tsundere',
      chattiness: 'normal',
      eventsEnabled: true,
      longSessionHours: 2,
      autoFullscreen: true,
      toolsEnabled: true,
      searchUrl: DEFAULT_SETTINGS.tools.searchUrl,
      extraApps: {},
      autostart: true
    });
    expect(f.ignoreApps).toEqual(DEFAULT_SETTINGS.events.ignoreApps);
    expect(f.ignoreApps).not.toBe(DEFAULT_SETTINGS.events.ignoreApps);
  });
});

describe('field tables', () => {
  it('maps every non-autostart field and lists restart fields', () => {
    expect(Object.keys(FIELD_PATHS)).toHaveLength(14);
    expect(FIELD_PATHS.outfit).toEqual(['outfit']);
    expect(FIELD_PATHS.personality).toEqual(['personality']);
    expect(FIELD_PATHS.games).toEqual(['quiet', 'games']);
    expect(RESTART_FIELDS).toEqual(['toolsEnabled', 'searchUrl', 'extraApps', 'longSessionHours']);
  });
});
