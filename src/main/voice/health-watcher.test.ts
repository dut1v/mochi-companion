import { describe, expect, it } from 'vitest';
import type { HelperHealth } from '../../shared/types';
import { HEALTH_POLL_MS, HealthWatcher, healthKey } from './health-watcher';

const health = (over: { sttReady?: boolean; ttsReady?: boolean; loaded?: boolean } = {}): HelperHealth => ({
  service: 'neko-helper',
  version: 1,
  tts: { ready: over.ttsReady ?? true, error: null },
  stt: { ready: over.sttReady ?? true, device: 'cuda', model: 'medium', loaded: over.loaded ?? true, error: null }
});

function setup(initialPings: (HelperHealth | null | Error)[] = []) {
  const pings = [...initialPings];
  const changes: (HelperHealth | null)[] = [];
  const timers: { ms: number; cb: () => void; cancelled: boolean }[] = [];
  let pingCalls = 0;
  const w = new HealthWatcher({
    async ping() {
      pingCalls++;
      const next = pings.shift();
      if (next instanceof Error) throw next;
      return next ?? null;
    },
    onChange: (h) => changes.push(h),
    setTimer: (ms, cb) => {
      const t = { ms, cb, cancelled: false };
      timers.push(t);
      return () => {
        t.cancelled = true;
      };
    },
    log: () => {}
  });
  const live = () => timers.filter((t) => !t.cancelled);
  /** Fires the pending timer and lets the ping settle. */
  const tick = async () => {
    const t = live().pop();
    if (!t) throw new Error('no pending timer');
    t.cancelled = true;
    t.cb();
    await new Promise((r) => setTimeout(r, 0));
  };
  return { w, pings, changes, timers, live, tick, pingCalls: () => pingCalls };
}

describe('healthKey', () => {
  it('ignores loaded', () => {
    expect(healthKey(health({ loaded: true }))).toBe(healthKey(health({ loaded: false })));
    expect(healthKey(health())).toBe('up:true:true');
    expect(healthKey(health({ sttReady: false }))).toBe('up:false:true');
    expect(healthKey(null)).toBe('down');
  });
});

describe('HealthWatcher', () => {
  it('polls every HEALTH_POLL_MS', async () => {
    const s = setup([null]);
    s.w.start(null);
    expect(s.live().map((t) => t.ms)).toEqual([HEALTH_POLL_MS]);
  });
  it('reports a helper that came up late', async () => {
    const s = setup([health()]);
    s.w.start(null);
    await s.tick();
    expect(s.changes).toEqual([health()]);
  });
  it('ignores polls that change nothing, including loaded', async () => {
    const s = setup([health({ loaded: false }), health({ loaded: true })]);
    s.w.start(health({ loaded: true }));
    await s.tick();
    await s.tick();
    expect(s.changes).toEqual([]);
  });
  it('reports a helper that died, once', async () => {
    const s = setup([null, null]);
    s.w.start(health());
    await s.tick();
    await s.tick();
    expect(s.changes).toEqual([null]);
  });
  it('a throwing ping counts as down', async () => {
    const s = setup([new Error('boom')]);
    s.w.start(health());
    await s.tick();
    expect(s.changes).toEqual([null]);
  });
  it('arms the next poll only after the previous ping settles', async () => {
    let release: (h: HelperHealth | null) => void = () => {};
    const timers: (() => void)[] = [];
    const w = new HealthWatcher({
      ping: () => new Promise((r) => (release = r)),
      onChange: () => {},
      setTimer: (_ms, cb) => {
        timers.push(cb);
        return () => {};
      },
      log: () => {}
    });
    w.start(null);
    expect(timers).toHaveLength(1);
    timers[0]();
    await Promise.resolve();
    expect(timers).toHaveLength(1);
    release(null);
    await new Promise((r) => setTimeout(r, 0));
    expect(timers).toHaveLength(2);
  });
  it('stop ends polling', async () => {
    const s = setup([health()]);
    s.w.start(null);
    s.w.stop();
    expect(s.live()).toHaveLength(0);
    expect(s.pingCalls()).toBe(0);
  });
  it('a ping that resolves after stop reports nothing and arms nothing', async () => {
    let release: (h: HelperHealth | null) => void = () => {};
    const changes: (HelperHealth | null)[] = [];
    let armed = 0;
    let fire: () => void = () => {};
    const w = new HealthWatcher({
      ping: () => new Promise((r) => (release = r)),
      onChange: (h) => changes.push(h),
      setTimer: (_ms, cb) => {
        armed++;
        fire = cb;
        return () => {};
      },
      log: () => {}
    });
    w.start(null);
    fire();
    w.stop();
    release(health());
    await new Promise((r) => setTimeout(r, 0));
    expect(changes).toEqual([]);
    expect(armed).toBe(1);
  });
});
