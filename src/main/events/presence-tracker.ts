import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { PcEvent } from './types';

export const AWAY_MS = 300_000;
export const ACTIVE_MS = 60_000;
export const NIGHT_DOZE_MS = 60_000;
export const DAY_START_HOUR = 5;

const HOUR_MS = 3_600_000;

const pad = (n: number): string => String(n).padStart(2, '0');

/** Local date ('YYYY-MM-DD') of the moment now - 5 h: the day starts at 05:00. */
export function dayKey(now: Date): string {
  const d = new Date(now.getTime() - DAY_START_HOUR * HOUR_MS);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 01:00-04:59 local time. */
export function isLateNight(now: Date): boolean {
  const h = now.getHours();
  return h >= 1 && h < DAY_START_HOUR;
}

export interface PresenceStore {
  lastDay(): string | null;
  setLastDay(day: string): void;
}

export function createPresenceStore(path: string, log: (line: string) => void): PresenceStore {
  let cached: string | null | undefined;
  const read = (): string | null => {
    try {
      const v = (JSON.parse(readFileSync(path, 'utf8')) as { lastDay?: unknown }).lastDay;
      return typeof v === 'string' ? v : null;
    } catch {
      return null;
    }
  };
  return {
    lastDay() {
      if (cached === undefined) cached = read();
      return cached;
    },
    setLastDay(day) {
      cached = day;
      try {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, JSON.stringify({ lastDay: day }), 'utf8');
      } catch (err) {
        log(`[events] presence store write failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
  };
}

export class PresenceTracker {
  private readonly longSessionHours: number;
  private readonly store: PresenceStore;
  private awayFrom: number | null = null;
  private sessionStart: number | null = null;
  private lateNightDay: string | null = null;
  private isDozing = false;

  constructor(opts: { longSessionHours: number; store: PresenceStore }) {
    this.longSessionHours = opts.longSessionHours;
    this.store = opts.store;
  }

  get dozing(): boolean {
    return this.isDozing;
  }

  get away(): boolean {
    return this.awayFrom !== null;
  }

  update(idleMs: number, now: Date): PcEvent[] {
    const t = now.getTime();
    const events: PcEvent[] = [];
    this.isDozing = idleMs >= AWAY_MS || (isLateNight(now) && idleMs >= NIGHT_DOZE_MS);
    if (this.sessionStart === null) this.sessionStart = t;

    if (idleMs >= AWAY_MS && this.awayFrom === null) this.awayFrom = t - idleMs;
    if (idleMs >= ACTIVE_MS) return events;

    // Active from here on.
    // first-today and late-night go before back: when one poll yields several, the director's gap then drops `back`, not the greeting.
    let back: PcEvent | null = null;
    if (this.awayFrom !== null) {
      back = { kind: 'back', awayMs: t - this.awayFrom };
      this.awayFrom = null;
      this.sessionStart = t;
    }
    const day = dayKey(now);
    if (day !== this.store.lastDay()) {
      events.push({ kind: 'first-today' });
      this.store.setLastDay(day);
    }
    if (isLateNight(now) && this.lateNightDay !== day) {
      events.push({ kind: 'late-night' });
      this.lateNightDay = day;
    }
    if (back) events.push(back);
    if (t - this.sessionStart >= this.longSessionHours * HOUR_MS) {
      events.push({ kind: 'long-session', hours: this.longSessionHours });
      this.sessionStart = t;
    }
    return events;
  }
}
