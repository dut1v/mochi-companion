import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared/settings';
import { FIELD_PATHS, RESTART_FIELDS, formOf, validatePatch } from './settings-patch';

const ROOT = 'C:\\proj\\neko';
const ok = () => null;

describe('validatePatch', () => {
  it('accepts a valid patch and normalizes it', () => {
    const r = validatePatch(
      {
        userName: '  Ann ',
        vrmPath: join(ROOT, 'models', 'mochi.vrm'),
        ignoreApps: [' a.exe ', '', 'A.exe', 'b.exe'],
        searchUrl: 'https://duck.example/?q=',
        chattiness: 'chatty',
        longSessionHours: 3,
        autostart: true
      },
      ROOT,
      ok,
      true
    );
    expect(r).toEqual({
      ok: true,
      patch: {
        userName: 'Ann',
        vrmPath: 'models/mochi.vrm',
        ignoreApps: ['a.exe', 'b.exe'],
        searchUrl: 'https://duck.example/?q=',
        chattiness: 'chatty',
        longSessionHours: 3,
        autostart: true
      }
    });
  });
  it('keeps a vrm path outside the root absolute, and resolves relative ones against the root', () => {
    const seen: string[] = [];
    const r = validatePatch({ vrmPath: 'D:\\models\\m.vrm' }, ROOT, (p) => (seen.push(p), null), true);
    expect(r).toEqual({ ok: true, patch: { vrmPath: 'D:\\models\\m.vrm' } });
    validatePatch({ vrmPath: 'models/a.vrm' }, ROOT, (p) => (seen.push(p), null), true);
    expect(seen[1]).toBe(join(ROOT, 'models/a.vrm'));
  });
  it.each([
    ['userName', 5, 'Up to 40 characters, no line breaks.'],
    ['userName', 'x'.repeat(41), 'Up to 40 characters, no line breaks.'],
    ['userName', 'a\nb', 'Up to 40 characters, no line breaks.'],
    ['vrmPath', '', 'Pick a .vrm file.'],
    ['vrmPath', 7, 'Pick a .vrm file.'],
    ['body', 'fbx', 'Pick 3D or Drawn.'],
    ['chattiness', 'loud', 'Pick Quiet, Normal or Chatty.'],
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
    expect(validatePatch({ [field]: value }, ROOT, ok, true)).toEqual({ ok: false, errors: { [field]: message } });
  });
  it('uses the text from checkVrm', () => {
    expect(validatePatch({ vrmPath: 'a.vrm' }, ROOT, () => 'No such file.', true)).toEqual({ ok: false, errors: { vrmPath: 'No such file.' } });
  });
  it('takes the drawn body only when this copy has it', () => {
    expect(validatePatch({ body: 'live2d' }, ROOT, ok, true)).toEqual({ ok: true, patch: { body: 'live2d' } });
    expect(validatePatch({ body: 'live2d' }, ROOT, ok, false)).toEqual({
      ok: false,
      errors: { body: 'This copy has no drawn Mochi.' }
    });
    expect(validatePatch({ body: 'vrm' }, ROOT, ok, false)).toEqual({ ok: true, patch: { body: 'vrm' } });
  });
  it('drops unknown keys and rejects a non-object', () => {
    expect(validatePatch({ nope: 1, userName: 'A' }, ROOT, ok, true)).toEqual({ ok: true, patch: { userName: 'A' } });
    expect(validatePatch(null, ROOT, ok, true)).toEqual({ ok: false, errors: {} });
    expect(validatePatch([], ROOT, ok, true)).toEqual({ ok: false, errors: {} });
    expect(validatePatch('x', ROOT, ok, true)).toEqual({ ok: false, errors: {} });
  });
  it('trims extra app names', () => {
    expect(validatePatch({ extraApps: { ' Steam ': 'C:\\S\\steam.exe' } }, ROOT, ok, true)).toEqual({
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
      body: 'vrm',
      vrmPath: DEFAULT_SETTINGS.vrmPath,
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
    expect(FIELD_PATHS.games).toEqual(['quiet', 'games']);
    expect(RESTART_FIELDS).toEqual(['toolsEnabled', 'searchUrl', 'extraApps', 'longSessionHours']);
  });
});
