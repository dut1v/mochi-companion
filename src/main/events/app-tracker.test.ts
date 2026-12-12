import { describe, expect, it } from 'vitest';
import { AppTracker } from './app-tracker';

const MIN = 60_000;

function base(): AppTracker {
  const t = new AppTracker();
  t.update(['Code.exe', 'steam.exe'], 0);
  return t;
}

describe('AppTracker', () => {
  it('the first sample is the baseline', () =>
    expect(new AppTracker().update(['Code.exe', 'steam.exe'], 0)).toEqual([]));
  it('a new app is started', () => {
    const t = base();
    expect(t.update(['Code.exe', 'steam.exe', 'Discord.exe'], 5000)).toEqual([{ kind: 'app-start', app: 'Discord.exe' }]);
  });
  it('an app gone for two polls is closed', () => {
    const t = base();
    expect(t.update(['Code.exe'], 10_000)).toEqual([]);
    expect(t.update(['Code.exe'], 15_000)).toEqual([{ kind: 'app-exit', app: 'steam.exe' }]);
    expect(t.update(['Code.exe'], 20_000)).toEqual([]);
  });
  it('one missing poll is not a close', () => {
    const t = base();
    t.update(['Code.exe', 'steam.exe', 'Discord.exe'], 5000);
    expect(t.update(['Code.exe', 'steam.exe'], 10_000)).toEqual([]);
    expect(t.update(['Code.exe', 'steam.exe', 'Discord.exe'], 15_000)).toEqual([]);
    expect(t.update(['Code.exe', 'steam.exe'], 20_000)).toEqual([]);
  });
  it('an app back within 10 minutes is not started again', () => {
    const t = base();
    t.update(['Code.exe', 'steam.exe', 'Discord.exe'], 5000);
    t.update(['Code.exe', 'steam.exe'], 10_000);
    expect(t.update(['Code.exe', 'steam.exe'], 15_000)).toEqual([{ kind: 'app-exit', app: 'Discord.exe' }]);
    expect(t.update(['Code.exe', 'steam.exe', 'Discord.exe'], 15_000 + 5 * MIN)).toEqual([]);
    const t0 = 15_000 + 5 * MIN;
    t.update(['Code.exe', 'steam.exe'], t0 + 5000);
    expect(t.update(['Code.exe', 'steam.exe'], t0 + 10_000)).toEqual([{ kind: 'app-exit', app: 'Discord.exe' }]);
    expect(t.update(['Code.exe', 'steam.exe', 'Discord.exe'], t0 + 10_000 + 11 * MIN)).toEqual([
      { kind: 'app-start', app: 'Discord.exe' },
    ]);
  });
  it('names compare case-insensitively, duplicates count once, shell apps are skipped', () => {
    const t = base();
    expect(t.update(['code.exe', 'CODE.EXE', 'Steam.exe', 'explorer.exe', 'ApplicationFrameHost.exe'], 5000)).toEqual([]);
    expect(t.update(['code.exe', 'Steam.exe'], 10_000)).toEqual([]);
  });
  it('exit event carries the latest spelling', () => {
    const t = base();
    t.update(['Code.exe', 'STEAM.exe'], 5000);
    t.update(['Code.exe'], 10_000);
    expect(t.update(['Code.exe'], 15_000)).toEqual([{ kind: 'app-exit', app: 'STEAM.exe' }]);
  });
});
