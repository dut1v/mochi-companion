import { describe, expect, it } from 'vitest';
import { cpuBusy, LoadTracker } from './load-tracker';

const cpuEvent = { kind: 'high-load', what: 'cpu' };
const ramEvent = { kind: 'high-load', what: 'ram' };

/** Feeds a constant sample every 5 s from `from` to `to` (ms) inclusive; returns all events. */
function feed(
  lt: LoadTracker,
  s: { cpu: number; freeRam: number },
  from: number,
  to: number,
): unknown[] {
  const out: unknown[] = [];
  for (let t = from; t <= to; t += 5000) out.push(...lt.update(s, t));
  return out;
}

describe('cpuBusy', () => {
  it('computes from os.cpus() deltas', () => {
    const t = (user: number, idle: number) => ({ user, nice: 0, sys: 0, idle, irq: 0 });
    expect(cpuBusy([t(100, 100)], [t(190, 110)])).toBeCloseTo(0.9);
    expect(cpuBusy([t(1, 1)], [t(1, 1)])).toBe(0);
    expect(cpuBusy([t(0, 0), t(0, 0)], [t(100, 0), t(0, 100)])).toBeCloseTo(0.5);
  });
});

describe('LoadTracker', () => {
  const ok = { cpu: 0.1, freeRam: 0.5 };

  it('high cpu for a minute fires once', () => {
    const lt = new LoadTracker();
    const hot = { cpu: 0.95, freeRam: 0.5 };
    expect(feed(lt, hot, 0, 55_000)).toEqual([]);
    expect(lt.update(hot, 60_000)).toEqual([cpuEvent]);
    expect(feed(lt, hot, 65_000, 300_000)).toEqual([]);
  });

  it('a dip resets the hold; re-arm needs < 0.8', () => {
    const lt = new LoadTracker();
    const hot = { cpu: 0.95, freeRam: 0.5 };
    const warm = { cpu: 0.85, freeRam: 0.5 };
    expect(feed(lt, hot, 0, 30_000)).toEqual([]);
    expect(feed(lt, warm, 35_000, 35_000)).toEqual([]);
    expect(feed(lt, hot, 40_000, 95_000)).toEqual([]);
    expect(lt.update(hot, 100_000)).toEqual([cpuEvent]);
    // 0.85 is not a recovery: a second minute of load stays silent
    expect(feed(lt, warm, 105_000, 105_000)).toEqual([]);
    expect(feed(lt, hot, 110_000, 200_000)).toEqual([]);
    // 0.7 re-arms
    expect(feed(lt, { cpu: 0.7, freeRam: 0.5 }, 205_000, 205_000)).toEqual([]);
    expect(feed(lt, hot, 210_000, 265_000)).toEqual([]);
    expect(lt.update(hot, 270_000)).toEqual([cpuEvent]);
  });

  it('low free ram for a minute fires once', () => {
    const lt = new LoadTracker();
    const low = { cpu: 0.1, freeRam: 0.05 };
    expect(feed(lt, low, 0, 55_000)).toEqual([]);
    expect(lt.update(low, 60_000)).toEqual([ramEvent]);
    expect(feed(lt, low, 65_000, 200_000)).toEqual([]);
    // 0.12 is below the re-arm level
    feed(lt, { cpu: 0.1, freeRam: 0.12 }, 205_000, 205_000);
    expect(feed(lt, low, 210_000, 300_000)).toEqual([]);
    feed(lt, { cpu: 0.1, freeRam: 0.2 }, 305_000, 305_000);
    expect(feed(lt, low, 310_000, 365_000)).toEqual([]);
    expect(lt.update(low, 370_000)).toEqual([ramEvent]);
  });

  it('a normal system never fires', () => {
    expect(feed(new LoadTracker(), ok, 0, 600_000)).toEqual([]);
  });
});
