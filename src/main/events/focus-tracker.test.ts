import { describe, expect, it } from 'vitest';
import { FocusTracker } from './focus-tracker';

const w = (app: string, title = app) => ({ app, title });

describe('FocusTracker', () => {
  it('the first window is the baseline', () => {
    const t = new FocusTracker();
    t.update(w('Code.exe'), 0);
    expect(t.update(w('Code.exe'), 200_000)).toEqual([]);
  });
  it('staying 90 s in a new app announces it once', () => {
    const t = new FocusTracker();
    t.update(w('Code.exe'), 0);
    t.update(w('chrome.exe', 'Docs'), 1000);
    expect(t.update(w('chrome.exe', 'YouTube'), 91_000)).toEqual([
      { kind: 'app-focus', app: 'chrome.exe', title: 'YouTube' },
    ]);
    expect(t.update(w('chrome.exe'), 200_000)).toEqual([]);
  });
  it('an Alt+Tab flurry says nothing', () => {
    const t = new FocusTracker();
    const steps: [string, number][] = [
      ['Code.exe', 0], ['chrome.exe', 1000], ['Code.exe', 30_000],
      ['chrome.exe', 60_000], ['Code.exe', 89_000], ['Code.exe', 200_000],
    ];
    for (const [app, now] of steps) expect(t.update(w(app), now)).toEqual([]);
  });
  it('coming back to an older app after another was announced', () => {
    const t = new FocusTracker();
    t.update(w('Code.exe'), 0);
    t.update(w('chrome.exe'), 1000);
    expect(t.update(w('chrome.exe'), 91_000)).toHaveLength(1);
    expect(t.update(w('Code.exe'), 100_000)).toEqual([]);
    expect(t.update(w('Code.exe'), 190_000)).toEqual([{ kind: 'app-focus', app: 'Code.exe', title: 'Code.exe' }]);
  });
  it('a null breaks the dwell', () => {
    const t = new FocusTracker();
    t.update(w('Code.exe'), 0);
    t.update(w('chrome.exe'), 1000);
    t.update(null, 50_000);
    t.update(w('chrome.exe'), 60_000);
    expect(t.update(w('chrome.exe'), 140_000)).toEqual([]);
    expect(t.update(w('chrome.exe'), 150_000)).toEqual([{ kind: 'app-focus', app: 'chrome.exe', title: 'chrome.exe' }]);
  });
  it('app names compare case-insensitively', () => {
    const t = new FocusTracker();
    t.update(w('Code.exe'), 0);
    expect(t.update(w('code.exe'), 200_000)).toEqual([]);
  });
  it('shell apps never get announced', () => {
    const t = new FocusTracker();
    t.update(w('Code.exe'), 0);
    t.update(w('explorer.exe'), 1000);
    expect(t.update(w('explorer.exe'), 200_000)).toEqual([]);
    expect(t.activity(200_000)).toBeNull();
  });
  it('activity reports the current app and time in it', () => {
    const t = new FocusTracker();
    t.update(w('chrome.exe', 'YouTube'), 1000);
    expect(t.activity(61_000)).toEqual({ app: 'chrome.exe', title: 'YouTube', sinceMs: 60_000 });
    t.update(null, 62_000);
    expect(t.activity(62_000)).toBeNull();
  });
});
