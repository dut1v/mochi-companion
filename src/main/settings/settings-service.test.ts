import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared/settings';
import type { Settings } from '../../shared/types';
import type { SettingChange } from '../settings-file';
import { SettingsService, type SettingsServiceDeps } from './settings-service';

function make(over: Partial<SettingsServiceDeps> = {}) {
  const settings: Settings = structuredClone(DEFAULT_SETTINGS);
  const calls: string[] = [];
  let auto = false;
  const deps = {
    settings,
    save: vi.fn((_c: SettingChange[]) => {
      calls.push('save');
    }),
    autostart: {
      get: () => auto,
      set: vi.fn((on: boolean) => {
        calls.push('autostart');
        auto = on;
      })
    },
    apply: {
      chattiness: vi.fn(),
      outfit: vi.fn(() => {
        calls.push('outfit');
      }),
      personality: vi.fn(() => {
        calls.push(`is ${settings.personality}`);
      })
    },
    log: vi.fn(),
    ...over
  } satisfies SettingsServiceDeps;
  return { svc: new SettingsService(deps), deps, settings, calls };
}

describe('SettingsService', () => {
  it('an unchanged form writes nothing', () => {
    const { svc, deps } = make();
    expect(svc.save(svc.form())).toEqual({ ok: true, restartNeeded: false });
    expect(deps.save).not.toHaveBeenCalled();
  });

  it('saves only changed fields in one write and updates the live object in place', () => {
    const { svc, deps, settings } = make();
    const events = settings.events;
    const r = svc.save({ ...svc.form(), userName: 'Ann', ignoreApps: ['a.exe'] });
    expect(r).toEqual({ ok: true, restartNeeded: false });
    expect(deps.save).toHaveBeenCalledTimes(1);
    expect(deps.save).toHaveBeenCalledWith([
      { path: ['userName'], value: 'Ann' },
      { path: ['events', 'ignoreApps'], value: ['a.exe'] }
    ]);
    expect(settings.userName).toBe('Ann');
    expect(settings.events).toBe(events);
    expect(events.ignoreApps).toEqual(['a.exe']);
    expect(deps.log).toHaveBeenCalledWith('[settings] saved: userName, ignoreApps');
  });

  it('a field from RESTART_FIELDS asks for a restart', () => {
    const a = make();
    expect(a.svc.save({ searchUrl: 'https://duck.example/?q=' })).toEqual({ ok: true, restartNeeded: true });
    const b = make();
    expect(b.svc.save({ userName: 'Bo' })).toEqual({ ok: true, restartNeeded: false });
  });

  it('invalid input changes nothing', () => {
    const { svc, deps, settings } = make();
    const r = svc.save({ userName: 'Ann', searchUrl: 'nope' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.searchUrl).toBeDefined();
    expect(svc.save('junk')).toEqual({ ok: false, errors: {} });
    expect(deps.save).not.toHaveBeenCalled();
    expect(settings.userName).toBe(DEFAULT_SETTINGS.userName);
  });

  it('a failed write keeps the live settings', () => {
    const save = vi.fn(() => {
      throw new Error('EBUSY');
    });
    const { svc, settings, deps } = make({ save });
    const r = svc.save({ userName: 'Ann', chattiness: 'chatty', autostart: true });
    expect(r).toEqual({
      ok: false,
      errors: {},
      message: "Couldn't write config/settings.json: EBUSY. Nothing was changed."
    });
    expect(settings.userName).toBe(DEFAULT_SETTINGS.userName);
    expect(settings.events.chattiness).toBe(DEFAULT_SETTINGS.events.chattiness);
    expect(deps.apply.chattiness).not.toHaveBeenCalled();
    expect(deps.autostart.set).not.toHaveBeenCalled();
  });

  it('a new chattiness is applied at once', () => {
    const { svc, deps, settings } = make();
    const chat = settings.events.chattiness === 'chatty' ? 'quiet' : 'chatty';
    svc.save({ chattiness: chat });
    expect(deps.apply.chattiness).toHaveBeenCalledWith(chat);
  });

  it('another outfit is saved and put on at once, without a restart', () => {
    const { svc, deps, settings, calls } = make();
    expect(svc.save({ outfit: 'dress' })).toEqual({ ok: true, restartNeeded: false });
    expect(settings.outfit).toBe('dress');
    expect(deps.save).toHaveBeenCalledWith([{ path: ['outfit'], value: 'dress' }]);
    expect(calls).toEqual(['save', 'outfit']);
    svc.save({ outfit: 'dress', userName: 'Ann' });
    expect(deps.apply.outfit).toHaveBeenCalledTimes(1); // the same outfit again changes nothing on her
  });

  it('another personality is saved and in force at once, without a restart; the same one again is no switch', () => {
    const { svc, deps, settings, calls } = make();
    expect(svc.save({ personality: 'kuudere' })).toEqual({ ok: true, restartNeeded: false });
    expect(settings.personality).toBe('kuudere');
    expect(deps.save).toHaveBeenCalledWith([{ path: ['personality'], value: 'kuudere' }]);
    expect(calls).toEqual(['save', 'is kuudere']);
    svc.save({ personality: 'kuudere', userName: 'Ann' });
    expect(deps.apply.personality).toHaveBeenCalledTimes(1);
  });

  it('an outfit that could not be saved is not put on', () => {
    const { svc, deps, settings } = make({
      save: () => {
        throw new Error('EBUSY');
      }
    });
    expect(svc.save({ outfit: 'dress' }).ok).toBe(false);
    expect(settings.outfit).toBe('vest');
    expect(deps.apply.outfit).not.toHaveBeenCalled();
  });

  it('autostart is set last and its failure is a warning', () => {
    const { svc, calls, deps } = make();
    expect(svc.save({ autostart: true, userName: 'Ann' })).toEqual({
      ok: true,
      restartNeeded: false
    });
    expect(calls).toEqual(['save', 'autostart']);
    expect(deps.save).toHaveBeenCalledWith([{ path: ['userName'], value: 'Ann' }]);

    const f = make({
      autostart: {
        get: () => false,
        set: () => {
          throw new Error('denied');
        }
      }
    });
    expect(f.svc.save({ autostart: true, userName: 'Ann' })).toEqual({
      ok: true,
      restartNeeded: false,
      warning: "Saved, but Windows didn't accept the autostart change: denied"
    });
    expect(f.settings.userName).toBe('Ann');
  });
});
