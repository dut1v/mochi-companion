import { describe, expect, it, vi } from 'vitest';
import type { SaveResult, SettingsForm, SettingsPatch } from '../../../shared/types';
import { AutoSave } from './auto-save';

const form = (over: Partial<SettingsForm> = {}): SettingsForm => ({
  userName: 'Alex', outfit: 'dress', personality: 'tsundere', chattiness: 'normal', eventsEnabled: true, ignoreApps: ['a.exe'], ignoreTitleWords: [], longSessionHours: 2,
  games: [], ignoreFullscreenApps: [], autoFullscreen: true, toolsEnabled: true, searchUrl: 'https://example.com/?q=%s', extraApps: {}, autostart: false, ...over
});
function setup(answer: (p: SettingsPatch) => SaveResult | Promise<SaveResult> = () => ({ ok: true, restartNeeded: false })) {
  const save = vi.fn(async (p: SettingsPatch) => answer(p));
  const onChange = vi.fn();
  return { save, onChange, auto: new AutoSave(save, form(), onChange) };
}

describe('AutoSave', () => {
  it('sends only the field that changed', async () => {
    const { auto, save } = setup();
    await auto.set('userName', 'Sam');
    expect(save.mock.calls).toEqual([[{ userName: 'Sam' }]]);
    expect(auto.form.userName).toBe('Sam');
    expect(auto.state.status).toBe('saved');
  });

  it('an unchanged value is not sent and says nothing', async () => {
    const { auto, save } = setup();
    await auto.set('ignoreApps', ['a.exe']);
    expect(save).not.toHaveBeenCalled();
    expect(auto.state.status).toBe('idle');
  });

  it('a refused field keeps its error, and the others are saved', async () => {
    const { auto, save } = setup((p) => ('searchUrl' in p ? { ok: false, errors: { searchUrl: 'Must be an http(s) address.' } } : { ok: true, restartNeeded: false }));
    await Promise.all([auto.set('searchUrl', 'nope'), auto.set('autostart', true)]);
    expect(save).toHaveBeenCalledTimes(2);
    expect(auto.form).toMatchObject({ searchUrl: 'https://example.com/?q=%s', autostart: true });
    expect(auto.state.errors).toEqual({ searchUrl: 'Must be an http(s) address.' });
    expect(auto.state.status).toBe('failed');
  });

  it('the error goes when the field is put right or put back', async () => {
    const { auto } = setup((p) => (p.searchUrl === 'nope' ? { ok: false, errors: { searchUrl: 'bad' } } : { ok: true, restartNeeded: false }));
    await auto.set('searchUrl', 'nope');
    await auto.set('searchUrl', 'https://example.com/?q=%s'); // as it was: nothing to send
    expect(auto.state.errors).toEqual({});
    expect(auto.state.status).toBe('idle');
  });

  it('saves one after another, the last value wins', async () => {
    const sent: unknown[] = [];
    let release = (): void => {};
    const first = new Promise<void>((r) => (release = r));
    const { auto } = setup(async (p) => {
      sent.push(p.userName);
      if (p.userName === 'one') await first;
      return { ok: true, restartNeeded: false };
    });
    const a = auto.set('userName', 'one');
    const b = auto.set('userName', 'two');
    await Promise.resolve();
    expect(sent).toEqual(['one']);
    release();
    await Promise.all([a, b]);
    expect(sent).toEqual(['one', 'two']);
    expect(auto.form.userName).toBe('two');
  });

  it('a file that cannot be written and a broken channel are both told', async () => {
    const full = setup(() => ({ ok: false, errors: {}, message: "Couldn't write config/settings.json" }));
    await full.auto.set('autostart', true);
    expect(full.auto.state).toMatchObject({ status: 'failed', message: "Couldn't write config/settings.json" });
    const gone = setup(() => Promise.reject(new Error('gone')));
    await gone.auto.set('autostart', true);
    expect(gone.auto.state).toMatchObject({ status: 'failed', message: 'Could not save.' });
    expect(gone.auto.form.autostart).toBe(false);
  });

  it('remembers that a restart is needed, and passes on a warning', async () => {
    const { auto } = setup((p) => ('toolsEnabled' in p ? { ok: true, restartNeeded: true } : { ok: true, restartNeeded: false, warning: 'Windows said no' }));
    await auto.set('toolsEnabled', false);
    await auto.set('autostart', true);
    expect(auto.state).toMatchObject({ status: 'saved', restartNeeded: true, message: 'Windows said no' });
  });

  it('takes over what was changed elsewhere, but not into a field that is wrong', async () => {
    const { auto } = setup((p) => ('searchUrl' in p ? { ok: false, errors: { searchUrl: 'bad' } } : { ok: true, restartNeeded: false }));
    await auto.set('searchUrl', 'nope');
    expect(auto.rebase(form({ chattiness: 'chatty', searchUrl: 'https://other.example/%s' }))).toEqual(['chattiness']);
    expect(auto.form.chattiness).toBe('chatty');
    expect(auto.state.errors.searchUrl).toBe('bad');
  });
});
