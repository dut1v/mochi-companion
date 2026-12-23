import { describe, it, expect, vi, afterEach } from 'vitest';
import { EventLoop, createLoadSampler, FAST_POLL_MS, SLOW_POLL_MS, QUIET_END_MIN_MS } from './event-loop';
import type { EventLoopDeps, FrontSample } from './event-loop';
import type { ForegroundInfo } from './fullscreen';
import type { Win32Probe } from './win32';
import type { PcEvent } from './types';
import { PresenceTracker, dayKey } from './presence-tracker';
import { Director } from '../director/director';
import { QuietMode } from '../quiet/quiet-mode';

const MONITOR = { x: 0, y: 0, width: 1920, height: 1080 };
const WINDOWED = { x: 100, y: 100, width: 800, height: 600 };

function fg(app: string, title = 'doc', bounds = WINDOWED, pid = 500): ForegroundInfo {
  return { app, title, pid, className: 'Cls', bounds, monitor: MONITOR };
}

const START = new Date(2026, 5, 10, 14, 0, 0).getTime();

function make(opts: { probe?: Win32Probe | null; todaySeen?: boolean; games?: string[]; ignoreFullscreenApps?: string[]; watch?: EventLoopDeps['watch'] } = {}) {
  let t = START;
  const logs: string[] = [];
  const spoken: PcEvent[] = [];
  const dozing: boolean[] = [];
  const quietCalls: string[] = [];
  const state = {
    fg: null as ForegroundInfo | null,
    apps: [] as string[],
    windows: null as Array<{ app: string; title: string }> | null,
    notif: 5,
    idle: 0,
  };
  const probe: Win32Probe | null =
    opts.probe !== undefined
      ? opts.probe
      : {
          foreground: () => state.fg,
          windowApps: (skip) =>
            state.windows ? state.windows.filter((w) => !(skip?.(w.title) ?? false)).map((w) => w.app) : state.apps,
          notificationState: () => state.notif,
          isBuried: () => false,
          raiseTopmost: () => {}, programOf: () => null,
        };
  const store = {
    day: opts.todaySeen ? dayKey(new Date(START)) : (null as string | null),
    lastDay() {
      return this.day;
    },
    setLastDay(d: string) {
      this.day = d;
    },
  };
  const quiet = new QuietMode(
    {
      hide: () => quietCalls.push('hide'),
      show: (p) => quietCalls.push(`show(${p})`),
      interrupt: () => quietCalls.push('interrupt'),
      unloadModels: () => quietCalls.push('unload'),
      loadModels: () => quietCalls.push('load'),
      wake: () => quietCalls.push('wake'),
      ended: () => quietCalls.push('ended'),
      log: () => {},
    },
    { autoFullscreen: true },
  );
  const sampleSpy: Array<{ fullscreen: boolean; gameRunning: boolean }> = [];
  const quietProxy = {
    sample: (s: { fullscreen: boolean; gameRunning: boolean }, n: number) => {
      sampleSpy.push(s);
      quiet.sample(s, n);
    },
    tick: (n: number) => quiet.tick(n),
    get active() {
      return quiet.active;
    },
  };
  const runner = { busy: false, lastUserTurnAt: 0 };
  const deps: EventLoopDeps = {
    probe,
    idleMs: () => state.idle,
    load: { sample: () => ({ cpu: 0, freeRam: 0.5 }) },
    now: () => t,
    date: () => new Date(t),
    selfPid: 1,
    events: {
      enabled: true,
      chattiness: 'normal',
      ignoreApps: ['KeePassXC.exe'],
      ignoreTitleWords: ['InPrivate'],
      longSessionHours: 2,
    },
    quietSettings: { autoFullscreen: true, games: opts.games ?? [], ignoreFullscreenApps: opts.ignoreFullscreenApps ?? [] },
    presence: new PresenceTracker({ longSessionHours: 2, store }),
    director: new Director(),
    speaker: {
      speak: (e) => {
        spoken.push(e);
        return Promise.resolve(true);
      },
    },
    quiet: quietProxy,
    runner,
    setDozing: (on) => dozing.push(on),
    watch: opts.watch,
    log: (l) => logs.push(l),
  };
  const loop = new EventLoop(deps);
  return {
    loop,
    state,
    logs,
    spoken,
    dozing,
    sampleSpy,
    quiet,
    runner,
    setNow: (n: number) => {
      t = n;
    },
    advance: (ms: number) => {
      t += ms;
    },
    get now() {
      return t;
    },
  };
}

describe('EventLoop', () => {
  it('exposes the agreed constants', () => {
    expect(FAST_POLL_MS).toBe(1500);
    expect(SLOW_POLL_MS).toBe(5000);
    expect(QUIET_END_MIN_MS).toBe(600_000);
  });

  it('works without win32', () => {
    const h = make({ probe: null });
    expect(() => {
      h.loop.pollFast();
      h.loop.pollSlow();
    }).not.toThrow();
    expect(h.spoken).toEqual([{ kind: 'first-today' }]);
    expect(h.loop.activity()).toBeNull();
  });

  it('remembers the last foreground that is not her own window, even an ignored one', () => {
    const h = make({ todaySeen: true });
    expect(h.loop.lastOtherForeground()).toBeNull();
    h.state.fg = fg('chrome.exe', 'start');
    h.loop.pollFast();
    expect(h.loop.lastOtherForeground()?.app).toBe('chrome.exe');
    h.state.fg = fg('Mochi.exe', 'Mochi', WINDOWED, 1); // she is in front (typing to her)
    h.advance(FAST_POLL_MS);
    h.loop.pollFast();
    expect(h.loop.lastOtherForeground()?.app).toBe('chrome.exe');
    h.state.fg = fg('KeePassXC.exe', 'Vault'); // ignored: still remembered, so the privacy guard can see it
    h.advance(FAST_POLL_MS);
    h.loop.pollFast();
    h.state.fg = fg('Mochi.exe', 'Mochi', WINDOWED, 1);
    h.advance(FAST_POLL_MS);
    h.loop.pollFast();
    expect(h.loop.lastOtherForeground()?.app).toBe('KeePassXC.exe');
  });

  it('ignored windows never reach the director or the prompt', () => {
    const h = make({ todaySeen: true });
    h.state.fg = fg('chrome.exe', 'start');
    h.loop.pollFast();
    h.state.fg = fg('KeePassXC.exe', 'Vault');
    for (let i = 0; i < 70; i++) {
      h.advance(FAST_POLL_MS);
      h.loop.pollFast();
    }
    expect(h.spoken).toEqual([]);
    expect(h.loop.activity()).toBeNull();

    const g = make({ todaySeen: true });
    g.state.fg = fg('chrome.exe', 'start');
    g.loop.pollFast();
    g.state.fg = fg('msedge.exe', 'News - InPrivate');
    for (let i = 0; i < 70; i++) {
      g.advance(FAST_POLL_MS);
      g.loop.pollFast();
    }
    expect(g.spoken).toEqual([]);
    expect(g.loop.activity()).toBeNull();
    expect(g.logs.join('\n')).not.toContain('InPrivate');
  });

  it('a title change inside the same app to a private one stops tracking', () => {
    const h = make({ todaySeen: true });
    h.state.fg = fg('msedge.exe', 'News');
    h.loop.pollFast();
    expect(h.loop.activity()?.app).toBe('msedge.exe');
    h.advance(FAST_POLL_MS);
    h.state.fg = fg('msedge.exe', 'Secret - InPrivate');
    h.loop.pollFast();
    expect(h.loop.activity()).toBeNull();
  });

  it('a new app after 90 s is spoken about', () => {
    const h = make({ todaySeen: true });
    h.state.fg = fg('code.exe', 'a');
    h.loop.pollFast();
    h.state.fg = fg('chrome.exe', 'Docs');
    for (let t = FAST_POLL_MS; t <= 92_000; t += FAST_POLL_MS) {
      h.setNow(START + t);
      h.loop.pollFast();
    }
    expect(h.spoken).toEqual([{ kind: 'app-focus', app: 'chrome.exe', title: 'Docs' }]);
    expect(h.logs.some((l) => l === '[director] app-focus chrome.exe → speak')).toBe(true);
  });

  it('only one line per poll', () => {
    const h = make({ todaySeen: true });
    h.state.apps = ['A.exe', 'B.exe'];
    h.loop.pollSlow();
    h.advance(SLOW_POLL_MS);
    h.state.apps = ['A.exe'];
    h.loop.pollSlow();
    h.advance(SLOW_POLL_MS);
    h.state.apps = ['A.exe', 'C.exe'];
    h.loop.pollSlow();
    expect(h.spoken).toHaveLength(1);
  });

  it('fullscreen for 3 s hides her; a long session ends with a comment', () => {
    const h = make({ todaySeen: true });
    h.state.fg = fg('game.exe', 'g', MONITOR);
    h.loop.pollFast();
    h.advance(1500);
    h.loop.pollFast();
    expect(h.quiet.active).toBe(false);
    h.advance(1500);
    h.loop.pollFast();
    expect(h.quiet.active).toBe(true);

    h.state.fg = fg('code.exe', 'a');
    for (let i = 0; i < 25; i++) {
      h.advance(FAST_POLL_MS);
      h.loop.pollFast();
    }
    expect(h.quiet.active).toBe(false);
    h.loop.quietEnded(300_000);
    expect(h.spoken).toEqual([]);
    h.loop.quietEnded(660_000);
    expect(h.spoken).toEqual([{ kind: 'quiet-end', ms: 660_000 }]);
  });

  it('an ignored fullscreen window still counts as fullscreen', () => {
    const h = make({ todaySeen: true });
    h.state.fg = fg('KeePassXC.exe', 'v', MONITOR);
    h.loop.pollFast();
    expect(h.sampleSpy.at(-1)?.fullscreen).toBe(true);
  });

  it('do-not-disturb blocks lines', () => {
    const h = make();
    h.state.notif = 1;
    h.loop.pollSlow();
    expect(h.spoken).toEqual([]);
    expect(h.logs).toContain('[director] first-today → dnd');
  });

  it('a listed game counts', () => {
    const h = make({ todaySeen: true, games: ['eldenring.exe'] });
    h.state.apps = ['EldenRing.exe'];
    h.loop.pollSlow();
    h.loop.pollFast();
    expect(h.sampleSpy.at(-1)).toEqual({ fullscreen: false, gameRunning: true });
  });

  it('dozing is reported on change only', () => {
    const h = make({ todaySeen: true });
    h.state.idle = 300_000;
    h.loop.pollSlow();
    h.advance(SLOW_POLL_MS);
    h.loop.pollSlow();
    expect(h.dozing).toEqual([true]);
    h.state.idle = 0;
    h.advance(SLOW_POLL_MS);
    h.loop.pollSlow();
    expect(h.dozing).toEqual([true, false]);
  });

  it('the hotkey counts as the user talking', () => {
    const h = make();
    h.loop.userActive();
    h.advance(30_000);
    h.loop.pollSlow();
    expect(h.spoken).toEqual([]);
    expect(h.logs).toContain('[director] first-today → conversation');
  });

  it('a user turn in the runner counts as the user talking', () => {
    const h = make();
    h.runner.lastUserTurnAt = h.now - 10_000;
    h.loop.pollSlow();
    expect(h.logs).toContain('[director] first-today → conversation');
  });

  it('a busy runner blocks lines', () => {
    const h = make();
    h.runner.busy = true;
    h.loop.pollSlow();
    expect(h.logs).toContain('[director] first-today → busy');
  });

  it('snooze', () => {
    const h = make();
    h.loop.snooze(true);
    expect(h.loop.snoozed).toBe(true);
    expect(h.loop.silentUntil).toBe(h.now + 3_600_000);
    h.loop.pollSlow();
    expect(h.logs).toContain('[director] first-today → snoozed');
    expect(h.spoken).toEqual([]);
    h.loop.snooze(false);
    expect(h.loop.snoozed).toBe(false);
    expect(h.loop.silentUntil).toBeNull();
    h.loop.emit({ kind: 'download-done', file: 'a.zip' });
    expect(h.spoken).toEqual([{ kind: 'download-done', file: 'a.zip' }]);
  });

  it('chattiness can be changed', () => {
    const h = make();
    h.loop.setChattiness('chatty');
    expect(h.loop.chattiness).toBe('chatty');
  });

  it('a rejected speak is logged, not thrown', async () => {
    const h = make();
    const loop = new EventLoop({
      ...({} as EventLoopDeps),
      probe: null,
      idleMs: () => 0,
      load: { sample: () => ({ cpu: 0, freeRam: 1 }) },
      now: () => START,
      date: () => new Date(START),
      selfPid: 1,
      events: { enabled: true, chattiness: 'normal', ignoreApps: [], ignoreTitleWords: [], longSessionHours: 2 },
      quietSettings: { autoFullscreen: true, games: [], ignoreFullscreenApps: [] },
      presence: new PresenceTracker({ longSessionHours: 2, store: { lastDay: () => null, setLastDay: () => {} } }),
      director: new Director(),
      speaker: { speak: () => Promise.reject(new Error('boom')) },
      quiet: { sample: () => {}, tick: () => {}, active: false },
      runner: { busy: false, lastUserTurnAt: 0 },
      setDozing: () => {},
      log: (l) => h.logs.push(l),
    });
    loop.pollSlow();
    await new Promise((r) => setTimeout(r, 0));
    expect(h.logs).toContain('[events] speak failed: boom');
  });

  it('start polls slow at once and stop clears the timers', () => {
    const h = make();
    h.loop.start();
    expect(h.spoken).toEqual([{ kind: 'first-today' }]);
    h.loop.stop();
    h.loop.stop();
  });
});

describe('EventLoop review fixes', () => {
  afterEach(() => vi.useRealTimers());

  it('her own window never touches the focus state', () => {
    const h = make({ todaySeen: true });
    h.state.fg = fg('chrome.exe', 'Docs');
    for (let t = 0; t <= 100_000; t += FAST_POLL_MS) {
      h.setNow(START + t);
      h.loop.pollFast();
    }
    h.state.fg = fg('electron.exe', 'Mochi', WINDOWED, 1);
    for (let t = 101_500; t <= 300_000; t += FAST_POLL_MS) {
      h.setNow(START + t);
      h.loop.pollFast();
    }
    expect(h.spoken).toEqual([]);
    expect(h.loop.activity()?.app).toBe('chrome.exe');
    h.state.fg = fg('chrome.exe', 'Docs');
    for (let t = 301_500; t <= 400_000; t += FAST_POLL_MS) {
      h.setNow(START + t);
      h.loop.pollFast();
    }
    expect(h.spoken).toEqual([]);
  });

  it('ignored apps in windowApps produce no start/exit', () => {
    const h = make({ todaySeen: true });
    h.state.apps = ['A.exe', 'KeePassXC.exe'];
    h.loop.pollSlow();
    h.state.apps = ['A.exe'];
    h.advance(SLOW_POLL_MS);
    h.loop.pollSlow();
    h.advance(SLOW_POLL_MS);
    h.loop.pollSlow();
    h.state.apps = ['A.exe', 'KeePassXC.exe'];
    h.advance(SLOW_POLL_MS);
    h.loop.pollSlow();
    expect(h.logs.filter((l) => l.includes('KeePass'))).toEqual([]);
    expect(h.spoken).toEqual([]);
  });

  it('an event while quiet is active is logged as quiet', () => {
    const h = make({ todaySeen: true });
    h.state.fg = fg('game.exe', 'g', MONITOR);
    for (let i = 0; i < 3; i++) {
      h.loop.pollFast();
      h.advance(1500);
    }
    h.loop.pollFast();
    expect(h.quiet.active).toBe(true);
    h.loop.emit({ kind: 'download-done', file: 'a.zip' });
    expect(h.logs).toContain('[director] download-done → quiet');
    expect(h.spoken).toEqual([]);
  });

  it.each([3, 4])('notification state %i counts as fullscreen', (n) => {
    const h = make({ todaySeen: true });
    h.state.notif = n;
    h.loop.pollSlow();
    h.loop.pollFast();
    expect(h.sampleSpy.at(-1)?.fullscreen).toBe(true);
  });

  it('an ignored title mid-dwell restarts the dwell', () => {
    const h = make({ todaySeen: true });
    h.state.fg = fg('chrome.exe', 'a');
    h.loop.pollFast();
    h.state.fg = fg('code.exe', 'b');
    let t = FAST_POLL_MS;
    for (; t <= 60_000; t += FAST_POLL_MS) {
      h.setNow(START + t);
      h.loop.pollFast();
    }
    h.state.fg = fg('code.exe', 'b - InPrivate');
    h.setNow(START + t);
    h.loop.pollFast();
    h.state.fg = fg('code.exe', 'b');
    for (t += FAST_POLL_MS; t <= 92_000; t += FAST_POLL_MS) {
      h.setNow(START + t);
      h.loop.pollFast();
    }
    expect(h.spoken).toEqual([]);
    for (; t <= 160_000; t += FAST_POLL_MS) {
      h.setNow(START + t);
      h.loop.pollFast();
    }
    expect(h.spoken).toHaveLength(1);
  });

  it('setChattiness reaches the director', () => {
    const normal = make({ todaySeen: true });
    normal.loop.emit({ kind: 'download-done', file: 'a' });
    normal.advance(240_000);
    normal.loop.emit({ kind: 'back', awayMs: 400_000 });
    expect(normal.spoken).toHaveLength(1);
    expect(normal.logs).toContain('[director] back → gap');

    const chatty = make({ todaySeen: true });
    chatty.loop.setChattiness('chatty');
    chatty.loop.emit({ kind: 'download-done', file: 'a' });
    chatty.advance(240_000);
    chatty.loop.emit({ kind: 'back', awayMs: 400_000 });
    expect(chatty.spoken).toHaveLength(2);
  });

  it('start/stop: no polls after stop, and start twice does not double polling', () => {
    vi.useFakeTimers();
    let fgCalls = 0;
    const h = make({
      todaySeen: true,
      probe: {
        foreground: () => {
          fgCalls++;
          return null;
        },
        windowApps: () => [],
        notificationState: () => 5,
        isBuried: () => false,
        raiseTopmost: () => {}, programOf: () => null,
      },
    });
    h.loop.start();
    h.loop.start();
    fgCalls = 0;
    vi.advanceTimersByTime(FAST_POLL_MS * 4);
    expect(fgCalls).toBe(4);
    h.loop.stop();
    fgCalls = 0;
    vi.advanceTimersByTime(60_000);
    expect(fgCalls).toBe(0);
  });

  it('a throwing poll is logged once per kind, never thrown', () => {
    vi.useFakeTimers();
    const h = make({
      todaySeen: true,
      probe: {
        foreground: () => {
          throw new Error('dead');
        },
        windowApps: () => [],
        notificationState: () => 5,
        isBuried: () => false,
        raiseTopmost: () => {}, programOf: () => null,
      },
    });
    expect(() => h.loop.start()).not.toThrow();
    vi.advanceTimersByTime(FAST_POLL_MS * 5);
    h.loop.stop();
    expect(h.logs.filter((l) => l === '[events] poll failed: dead')).toHaveLength(1);
  });

  it('a fullscreen game at startup: no greeting before quiet mode', () => {
    vi.useFakeTimers();
    const h = make({ games: [] });
    h.state.fg = fg('game.exe', 'g', MONITOR);
    h.loop.start();
    expect(h.spoken).toEqual([]);
    expect(h.logs).toContain('[director] first-today → quiet');
    h.loop.stop();
  });
});

describe('EventLoop fix wave', () => {
  it('a private-only browser window produces no app-start and no log of its title', () => {
    const h = make({ todaySeen: true });
    h.state.windows = [{ app: 'A.exe', title: 'Notes' }];
    h.loop.pollSlow();
    h.advance(SLOW_POLL_MS);
    h.state.windows = [
      { app: 'A.exe', title: 'Notes' },
      { app: 'msedge.exe', title: 'Secret - InPrivate' },
    ];
    h.loop.pollSlow();
    h.advance(SLOW_POLL_MS);
    h.state.windows = [{ app: 'A.exe', title: 'Notes' }];
    h.loop.pollSlow();
    expect(h.spoken).toEqual([]);
    expect(h.logs.join('\n')).not.toMatch(/msedge|InPrivate/);
    h.advance(SLOW_POLL_MS);
    h.state.windows = [
      { app: 'A.exe', title: 'Notes' },
      { app: 'msedge.exe', title: 'News' },
    ];
    h.loop.pollSlow();
    expect(h.logs.some((l) => l.includes('app-start msedge.exe'))).toBe(true);
  });

  it('a listed app that fills the monitor does not count as fullscreen', () => {
    const h = make({ todaySeen: true, ignoreFullscreenApps: ['zen.exe'] });
    h.state.fg = fg('Zen.exe', 'Docs', MONITOR);
    h.loop.pollFast();
    expect(h.sampleSpy.at(-1)?.fullscreen).toBe(false);
    h.state.fg = fg('game.exe', 'g', MONITOR);
    h.loop.pollFast();
    expect(h.sampleSpy.at(-1)?.fullscreen).toBe(true);
  });

  it('the notification-state fullscreen still counts for a listed app', () => {
    const h = make({ todaySeen: true, ignoreFullscreenApps: ['zen.exe'] });
    h.state.notif = 3;
    h.loop.pollSlow();
    h.state.fg = fg('zen.exe', 'Video', MONITOR);
    h.loop.pollFast();
    expect(h.sampleSpy.at(-1)?.fullscreen).toBe(true);
  });

  it('a window with an unreadable exe name is untrackable but still checked for fullscreen', () => {
    const h = make({ todaySeen: true });
    h.state.fg = fg('', 'secret game', MONITOR);
    h.loop.pollFast();
    expect(h.sampleSpy.at(-1)?.fullscreen).toBe(true);
    expect(h.loop.activity()).toBeNull();
    h.state.fg = fg('', 'x', WINDOWED);
    h.loop.pollFast();
    expect(h.sampleSpy.at(-1)?.fullscreen).toBe(false);
    expect(h.loop.activity()).toBeNull();
  });
});

describe('createLoadSampler', () => {
  it('first sample has cpu 0 and a sane free-RAM fraction', () => {
    const s = createLoadSampler();
    const a = s.sample();
    expect(a.cpu).toBe(0);
    expect(a.freeRam).toBeGreaterThan(0);
    expect(a.freeRam).toBeLessThanOrEqual(1);
    const b = s.sample();
    expect(b.cpu).toBeGreaterThanOrEqual(0);
    expect(b.cpu).toBeLessThanOrEqual(1);
  });
});

describe('EventLoop watch', () => {
  const watched = (opts: Parameters<typeof make>[0] = {}) => {
    const seen: FrontSample[] = [];
    const h = make({ todaySeen: true, watch: (s) => seen.push(s), ...opts });
    const look = (f: ForegroundInfo | null) => {
      h.state.fg = f;
      h.loop.pollFast();
      return seen.at(-1)!;
    };
    return { h, seen, look };
  };

  it('reports the front program without its title, and whether it covers the monitor', () => {
    const { h, look } = watched();
    h.state.idle = 1234;
    const s = look(fg('Game.exe', 'secret title', MONITOR, 77));
    expect(s).toEqual({ now: START, idleMs: 1234, front: { app: 'Game.exe', pid: 77 }, fullscreen: true });
    expect(look(fg('Game.exe')).fullscreen).toBe(false);
  });

  it('never names ignored windows, parts of Windows or herself', () => {
    const { look } = watched();
    for (const f of [fg('KeePassXC.exe', 'x', MONITOR), fg('Zen.exe', 'a - InPrivate', MONITOR), fg('explorer.exe'), fg('Mochi.exe', 'Mochi', WINDOWED, 1), null]) {
      expect(look(f)).toMatchObject({ front: null, fullscreen: false });
    }
  });

  it('a program that may be fullscreen without quiet mode is not reported as fullscreen', () => {
    const { look } = watched({ ignoreFullscreenApps: ['Zen.exe'] });
    expect(look(fg('zen.exe', 'video', MONITOR))).toMatchObject({ front: { app: 'zen.exe' }, fullscreen: false });
  });

  it('a failing watcher does not stop the other events', () => {
    const h = make({ todaySeen: true, watch: () => { throw new Error('dead'); } });
    h.state.fg = fg('Code.exe');
    h.loop.pollFast();
    h.loop.pollFast();
    expect(h.loop.activity()).toMatchObject({ app: 'Code.exe' });
    expect(h.logs.filter((l) => l === '[events] poll failed: dead')).toHaveLength(1);
  });
});
