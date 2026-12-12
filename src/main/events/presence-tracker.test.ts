import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  createPresenceStore,
  dayKey,
  isLateNight,
  PresenceTracker,
  type PresenceStore,
} from './presence-tracker';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m);

function memStore(initial: string | null): PresenceStore & { value: string | null } {
  const s = {
    value: initial,
    lastDay: () => s.value,
    setLastDay: (d: string) => {
      s.value = d;
    },
  };
  return s;
}

describe('presence helpers', () => {
  it('dayKey starts the day at 05:00', () => {
    expect(dayKey(at(12, 4, 59))).toBe('2026-12-11');
    expect(dayKey(at(12, 5, 0))).toBe('2026-12-12');
  });
  it('late night is 01:00-04:59', () =>
    expect([at(12, 0, 59), at(12, 1), at(12, 4, 59), at(12, 5)].map(isLateNight)).toEqual([
      false,
      true,
      true,
      false,
    ]));
});

describe('PresenceTracker', () => {
  it('first-today once per day, only when active', () => {
    const store = memStore(null);
    const p = new PresenceTracker({ longSessionHours: 8, store });
    expect(p.update(120_000, at(12, 10, 0))).toEqual([]);
    expect(p.update(1000, at(12, 10, 1))).toEqual([{ kind: 'first-today' }]);
    expect(store.value).toBe('2026-12-12');
    expect(p.update(0, at(12, 11, 0))).toEqual([]);
    const p2 = new PresenceTracker({ longSessionHours: 8, store });
    expect(p2.update(0, at(12, 12, 0))).toEqual([]);
  });

  it('back after 5+ minutes away', () => {
    const p = new PresenceTracker({ longSessionHours: 8, store: memStore('2026-12-12') });
    p.update(0, at(12, 10, 0));
    expect(p.update(300_000, at(12, 10, 5))).toEqual([]);
    expect(p.away).toBe(true);
    expect(p.update(2000, at(12, 10, 20))).toEqual([{ kind: 'back', awayMs: 1_200_000 }]);
    expect(p.away).toBe(false);
  });

  it('a short break is not "back"', () => {
    const p = new PresenceTracker({ longSessionHours: 8, store: memStore('2026-12-12') });
    p.update(0, at(12, 10, 0));
    expect(p.update(200_000, at(12, 10, 4))).toEqual([]);
    expect(p.away).toBe(false);
    expect(p.update(1000, at(12, 10, 5))).toEqual([]);
  });

  it('dozing', () => {
    const p = new PresenceTracker({ longSessionHours: 8, store: memStore('2026-12-12') });
    p.update(299_000, at(12, 14, 0));
    expect(p.dozing).toBe(false);
    p.update(300_000, at(12, 14, 1));
    expect(p.dozing).toBe(true);
    p.update(59_000, at(13, 2, 0));
    expect(p.dozing).toBe(false);
    p.update(60_000, at(13, 2, 1));
    expect(p.dozing).toBe(true);
    p.update(0, at(13, 2, 2));
    expect(p.dozing).toBe(false);
  });

  it('long session every N hours', () => {
    const p = new PresenceTracker({ longSessionHours: 2, store: memStore('2026-12-12') });
    p.update(0, at(12, 10, 0));
    expect(p.update(0, at(12, 11, 59))).toEqual([]);
    expect(p.update(0, at(12, 12, 0))).toEqual([{ kind: 'long-session', hours: 2 }]);
    expect(p.update(0, at(12, 13, 0))).toEqual([]);
  });

  it('a break restarts the session clock', () => {
    const p = new PresenceTracker({ longSessionHours: 2, store: memStore('2026-12-12') });
    p.update(0, at(12, 10, 0));
    p.update(400_000, at(12, 11, 0));
    p.update(0, at(12, 11, 30));
    expect(p.update(0, at(12, 12, 0))).toEqual([]);
  });

  it('late night once per night, only when active', () => {
    const p = new PresenceTracker({ longSessionHours: 8, store: memStore('2026-12-11') });
    expect(p.update(120_000, at(12, 1, 30))).toEqual([]);
    expect(p.update(0, at(12, 1, 31))).toEqual([{ kind: 'late-night' }]);
    expect(p.update(0, at(12, 2, 30))).toEqual([]);
    const next = p.update(0, at(13, 1, 10));
    expect(next).toContainEqual({ kind: 'late-night' });
    expect(next).toContainEqual({ kind: 'first-today' });
  });
});

describe('createPresenceStore', () => {
  it('survives a restart and ignores garbage', () => {
    const dir = mkdtempSync(join(tmpdir(), 'neko-presence-'));
    const path = join(dir, 'presence.json');
    const log = vi.fn();
    expect(createPresenceStore(path, log).lastDay()).toBeNull();
    const s = createPresenceStore(path, log);
    s.setLastDay('2026-12-12');
    expect(createPresenceStore(path, log).lastDay()).toBe('2026-12-12');
    writeFileSync(path, '{not json');
    expect(createPresenceStore(path, log).lastDay()).toBeNull();
    writeFileSync(path, '{"lastDay": 5}');
    expect(createPresenceStore(path, log).lastDay()).toBeNull();
    expect(log).not.toHaveBeenCalled();
  });

  it('logs a write error instead of throwing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'neko-presence-'));
    writeFileSync(join(dir, 'file'), 'x'); // a file where a directory is needed
    const log = vi.fn();
    const s = createPresenceStore(join(dir, 'file', 'presence.json'), log);
    expect(() => s.setLastDay('2026-12-12')).not.toThrow();
    expect(log).toHaveBeenCalledTimes(1);
  });
  it('first-today and late-night come before back in the same poll', () => {
    const q = new PresenceTracker({ longSessionHours: 2, store: memStore('2026-12-10') });
    q.update(30 * 60_000, at(12, 1, 30));
    const both = q.update(0, at(12, 2, 30));
    expect(both.map((e) => e.kind)).toEqual(['first-today', 'late-night', 'back']);
  });
});
