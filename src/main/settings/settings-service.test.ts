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
    root: 'C:\\proj\\neko',
    save: vi.fn((_c: SettingChange[]) => {
      calls.push('save');
    }),
    checkVrm: vi.fn(() => null as string | null),
    live2dAvailable: () => true,
    autostart: {
      get: () => auto,
      set: vi.fn((on: boolean) => {
        calls.push('autostart');
        auto = on;
      })
    },
    apply: {
      chattiness: vi.fn(),
      bodyChanged: vi.fn(() => {
        calls.push('body');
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
    expect(deps.apply.bodyChanged).not.toHaveBeenCalled();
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

  it('chattiness and vrmPath changes are applied', () => {
    const { svc, deps, settings } = make();
    const chat = settings.events.chattiness === 'chatty' ? 'quiet' : 'chatty';
    svc.save({ chattiness: chat, vrmPath: 'C:\\proj\\neko\\models\\x.vrm' });
    expect(deps.apply.chattiness).toHaveBeenCalledWith(chat);
    expect(deps.apply.bodyChanged).toHaveBeenCalledTimes(1);
    expect(settings.vrmPath).toBe('models/x.vrm');
  });

  it('another look reloads her once', () => {
    const { svc, deps, settings } = make();
    expect(svc.save({ body: 'live2d' })).toEqual({ ok: true, restartNeeded: false });
    expect(settings.body).toBe('live2d');
    expect(deps.save).toHaveBeenCalledWith([{ path: ['body'], value: 'live2d' }]);
    expect(deps.apply.bodyChanged).toHaveBeenCalledTimes(1);
    svc.save({ body: 'vrm', vrmPath: 'C:\\proj\\neko\\models\\x.vrm' });
    expect(deps.apply.bodyChanged).toHaveBeenCalledTimes(2);
  });

  it('another 3D model does not reload the drawn body, unless 3D stands in for it', () => {
    const drawn = make();
    drawn.settings.body = 'live2d';
    drawn.svc.save({ vrmPath: 'C:\\proj\\neko\\models\\x.vrm' });
    expect(drawn.deps.apply.bodyChanged).not.toHaveBeenCalled();
    const standIn = make({ live2dAvailable: () => false });
    standIn.settings.body = 'live2d';
    standIn.svc.save({ vrmPath: 'C:\\proj\\neko\\models\\x.vrm' });
    expect(standIn.deps.apply.bodyChanged).toHaveBeenCalledTimes(1);
  });

  it('a non-VRM file is refused and the old model stays', () => {
    const { svc, deps, settings } = make({ checkVrm: () => 'Not a VRM file.' });
    const r = svc.save({ vrmPath: 'C:\\proj\\neko\\models\\x.txt' });
    expect(r).toEqual({ ok: false, errors: { vrmPath: 'Not a VRM file.' } });
    expect(deps.apply.bodyChanged).not.toHaveBeenCalled();
    expect(deps.save).not.toHaveBeenCalled();
    expect(settings.vrmPath).toBe(DEFAULT_SETTINGS.vrmPath);
  });

  it('autostart is set last and its failure is a warning', () => {
    const { svc, calls, deps } = make();
    expect(svc.save({ autostart: true, vrmPath: 'C:\\proj\\neko\\models\\x.vrm', userName: 'Ann' })).toEqual({
      ok: true,
      restartNeeded: false
    });
    expect(calls).toEqual(['save', 'body', 'autostart']);
    expect(deps.save).toHaveBeenCalledWith([
      { path: ['userName'], value: 'Ann' },
      { path: ['vrmPath'], value: 'models/x.vrm' }
    ]);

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
