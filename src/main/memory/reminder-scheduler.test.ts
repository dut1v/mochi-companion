import { describe, expect, it } from 'vitest';
import type { Notice } from '../../shared/types';
import { openMemoryStore, type Reminder } from './memory-store';
import {
  MISSED_AFTER_MS,
  REMINDER_RETRY_MS,
  SCHEDULER_ERROR_BACKOFF_MS,
  ReminderScheduler,
  SCHEDULER_MAX_WAIT_MS,
} from './reminder-scheduler';
import { WORDS } from '../personality';
import { createNotices } from '../personality/notices';

const say = createNotices(() => WORDS.tsundere);

function setup(opts: { t0?: number; can?: () => boolean; throwOnDeliver?: boolean } = {}) {
  const store = openMemoryStore(':memory:', () => {});
  let t = opts.t0 ?? new Date(2026, 11, 12, 18, 0).getTime();
  const timers: { ms: number; cb: () => void; live: boolean }[] = [];
  const delivered: { n: Notice; r: Reminder }[] = [];
  const logs: string[] = [];
  let canDeliver = true;
  const make = () =>
    new ReminderScheduler({
      store,
      now: () => t,
      setTimer: (ms, cb) => {
        const e = { ms, cb, live: true };
        timers.push(e);
        return () => {
          e.live = false;
        };
      },
      canDeliver: opts.can ?? (() => canDeliver),
      deliver: (r, missedAt) => {
        if (opts.throwOnDeliver) throw new Error('boom');
        delivered.push({ n: say.reminder(r, missedAt), r });
      },
      log: (l) => logs.push(l),
    });
  const live = () => timers.filter((e) => e.live);
  /** Advance the clock and fire the latest live timer, like a real wake. */
  const wake = (advance: number) => {
    t += advance;
    const e = live().at(-1);
    if (!e) throw new Error('no live timer');
    e.live = false;
    e.cb();
  };
  return {
    store,
    make,
    timers,
    live,
    wake,
    delivered,
    logs,
    now: () => t,
    advance: (ms: number) => (t += ms),
    setCan: (v: boolean) => (canDeliver = v),
  };
}

describe('ReminderScheduler', () => {
  it('fires on time when it can deliver', () => {
    const s = setup();
    const r = s.store.addReminder('reminder', 'call mom', s.now() + 60_000, s.now());
    const sch = s.make();
    sch.start(s.now());
    expect(s.live()).toHaveLength(1);
    expect(s.live()[0].ms).toBe(60_000);
    s.wake(60_000);
    expect(s.delivered).toHaveLength(1);
    expect(s.delivered[0].r.id).toBe(r.id);
    expect(s.delivered[0].n.text).toBe('Hey, you asked me to remind you: call mom');
    expect(s.store.activeReminders()).toEqual([]);
    expect(s.logs).toEqual([`[reminder] delivered #${r.id}`]);
    expect(s.logs.join()).not.toContain('call mom');
    expect(s.live()).toHaveLength(0);
  });

  it('waits while it cannot deliver, then fires once', () => {
    const s = setup();
    s.store.addReminder('timer', 'tea', s.now() + 1000, s.now());
    const sch = s.make();
    sch.start(s.now());
    s.setCan(false);
    s.wake(1000);
    for (let i = 0; i < 5; i++) {
      expect(s.live().at(-1)!.ms).toBe(REMINDER_RETRY_MS);
      expect(s.delivered).toHaveLength(0);
      s.wake(REMINDER_RETRY_MS);
    }
    s.setCan(true);
    s.wake(REMINDER_RETRY_MS);
    expect(s.delivered).toHaveLength(1);
    expect(s.delivered[0].n.text).toBe('Hey! Your tea timer is done.');
    expect(s.live()).toHaveLength(0);
  });

  it('a long wait while away is delivered as missed', () => {
    const s = setup();
    const due = s.now() + 1000;
    s.store.addReminder('reminder', 'x', due, s.now());
    const sch = s.make();
    sch.start(s.now());
    s.setCan(false);
    s.wake(1000);
    s.setCan(true);
    s.wake(MISSED_AFTER_MS);
    expect(s.delivered[0].n.text).toMatch(/^You missed this at \d\d:\d\d, dummy\. /);
    expect(s.logs).toEqual([expect.stringMatching(/^\[reminder\] delivered #\d+ \(missed\)$/)]);
  });

  it('a restart before the time still fires', () => {
    const s = setup();
    s.store.addReminder('reminder', 'x', s.now() + 600_000, s.now());
    const first = s.make();
    first.start(s.now());
    first.stop();
    expect(s.live()).toHaveLength(0);
    s.advance(10_000);
    const second = s.make();
    second.start(s.now());
    expect(s.live()[0].ms).toBe(SCHEDULER_MAX_WAIT_MS);
    s.wake(590_000);
    expect(s.delivered).toHaveLength(1);
    expect(s.delivered[0].n.text).toBe('Hey, you asked me to remind you: x');
  });

  it('missed while off: delivered at start as missed', () => {
    const s = setup();
    const due = new Date(2026, 11, 12, 9, 0).getTime();
    s.store.addReminder('reminder', 'call mom', due, due - 1000);
    const sch = s.make();
    sch.start(s.now());
    expect(s.delivered).toHaveLength(1);
    expect(s.delivered[0].n.text).toBe('You missed this at 09:00, dummy. Hey, you asked me to remind you: call mom');
    expect(s.store.activeReminders()).toEqual([]);
    sch.stop();
    const again = s.make();
    again.start(s.now());
    expect(s.delivered).toHaveLength(1);
  });

  it('a reminder due just before start is missed, one after is not', () => {
    const s = setup();
    s.store.addReminder('reminder', 'a', s.now() - 5000, s.now() - 10_000);
    s.store.addReminder('reminder', 'b', s.now() + 5000, s.now() - 10_000);
    const sch = s.make();
    sch.start(s.now());
    expect(s.delivered.map((d) => d.n.text.startsWith('You missed'))).toEqual([true]);
    s.wake(5000);
    expect(s.delivered.map((d) => d.n.text.startsWith('You missed'))).toEqual([true, false]);
  });

  it('cancel before due: never fires', () => {
    const s = setup();
    const r = s.store.addReminder('reminder', 'x', s.now() + 60_000, s.now());
    const sch = s.make();
    sch.start(s.now());
    s.store.completeReminder(r.id, s.now());
    sch.changed();
    expect(s.live()).toHaveLength(0);
    s.advance(120_000);
    expect(s.delivered).toEqual([]);
  });

  it('changed re-arms for an earlier reminder and keeps one live timer', () => {
    const s = setup();
    s.store.addReminder('reminder', 'late', s.now() + 600_000, s.now());
    const sch = s.make();
    sch.start(s.now());
    s.store.addReminder('timer', 'soon', s.now() + 5000, s.now());
    sch.changed();
    expect(s.live()).toHaveLength(1);
    expect(s.live()[0].ms).toBe(5000);
  });

  it('two at the same minute: two notices', () => {
    const s = setup();
    const due = s.now() + 60_000;
    s.store.addReminder('reminder', 'one', due, s.now());
    s.store.addReminder('reminder', 'two', due, s.now());
    const sch = s.make();
    sch.start(s.now());
    s.wake(60_000);
    expect(s.delivered.map((d) => d.r.text)).toEqual(['one', 'two']);
    expect(s.store.activeReminders()).toEqual([]);
  });

  it('never waits longer than SCHEDULER_MAX_WAIT_MS and re-reads on wake', () => {
    const s = setup();
    const due = s.now() + 365 * 86_400_000;
    s.store.addReminder('reminder', 'far', due, s.now());
    const sch = s.make();
    sch.start(s.now());
    expect(s.live()[0].ms).toBe(SCHEDULER_MAX_WAIT_MS);
    s.wake(SCHEDULER_MAX_WAIT_MS);
    expect(s.delivered).toEqual([]);
    expect(s.live()[0].ms).toBe(SCHEDULER_MAX_WAIT_MS);
    // the PC slept past the due time: the next wake finds it by wall clock
    s.wake(366 * 86_400_000);
    expect(s.delivered).toHaveLength(1);
    expect(s.delivered[0].n.text).toMatch(/^You missed this at \d{4}-\d\d-\d\d \d\d:\d\d, dummy\./);
  });

  it('delivery failure is logged and the reminder is still completed once', () => {
    const s = setup({ throwOnDeliver: true });
    const r = s.store.addReminder('reminder', 'secret text', s.now() + 1000, s.now());
    const sch = s.make();
    sch.start(s.now());
    s.wake(1000);
    expect(s.store.activeReminders()).toEqual([]);
    expect(s.logs).toEqual(['[reminder] delivery failed: boom']);
    expect(s.logs.join()).not.toContain('secret text');
    expect(s.live()).toHaveLength(0);
    expect(r.id).toBeGreaterThan(0);
  });

  it('completes only after deliver', () => {
    const s = setup();
    const r = s.store.addReminder('reminder', 'x', s.now() + 1000, s.now());
    let activeDuringDeliver = -1;
    const sch = new ReminderScheduler({
      store: s.store,
      now: s.now,
      setTimer: (ms, cb) => {
        const e = { ms, cb, live: true };
        s.timers.push(e);
        return () => {
          e.live = false;
        };
      },
      canDeliver: () => true,
      deliver: () => {
        activeDuringDeliver = s.store.activeReminders().filter((a) => a.id === r.id).length;
      },
      log: () => {},
    });
    sch.start(s.now());
    s.wake(1000);
    expect(activeDuringDeliver).toBe(1);
  });

  it('stop cancels the timer', () => {
    const s = setup();
    s.store.addReminder('reminder', 'x', s.now() + 1000, s.now());
    const sch = s.make();
    sch.start(s.now());
    sch.stop();
    expect(s.live()).toHaveLength(0);
  });
  describe('store failures', () => {
    it('an activeReminders error is logged once, re-armed at 60 s, and works again after recovery', () => {
      const s = setup();
      s.store.addReminder('timer', 'tea', s.now() + 1000, s.now());
      const real = s.store.activeReminders.bind(s.store);
      let broken = true;
      s.store.activeReminders = () => {
        if (broken) throw new Error('SQLITE_BUSY: database is locked');
        return real();
      };
      const sch = s.make();
      expect(() => sch.start(s.now())).not.toThrow();
      expect(SCHEDULER_ERROR_BACKOFF_MS).toBe(60_000);
      expect(s.live().at(-1)!.ms).toBe(SCHEDULER_ERROR_BACKOFF_MS);
      s.wake(SCHEDULER_ERROR_BACKOFF_MS);
      s.wake(SCHEDULER_ERROR_BACKOFF_MS);
      expect(s.logs).toEqual(['[reminder] scheduler error: SQLITE_BUSY: database is locked']);
      broken = false;
      s.wake(SCHEDULER_ERROR_BACKOFF_MS);
      expect(s.delivered).toHaveLength(1);
    });

    it('a completeReminder error: delivered exactly once across several wakes', () => {
      const s = setup();
      s.store.addReminder('reminder', 'call mom', s.now() + 1000, s.now());
      s.store.completeReminder = () => {
        throw new Error('attempt to write a readonly database');
      };
      const sch = s.make();
      sch.start(s.now());
      s.wake(1000);
      expect(s.live().at(-1)!.ms).toBe(SCHEDULER_ERROR_BACKOFF_MS);
      s.wake(SCHEDULER_ERROR_BACKOFF_MS); // the retry skips the already delivered reminder
      sch.changed();
      s.advance(SCHEDULER_ERROR_BACKOFF_MS);
      sch.start(s.now()); // even a restart of the scheduler in the same session
      expect(s.delivered).toHaveLength(1);
      expect(s.logs.filter((l) => l.startsWith('[reminder] scheduler error'))).toHaveLength(1);
    });

    it('a canDeliver error does not escape the timer', () => {
      const s = setup({
        can: () => {
          throw new Error('probe died');
        },
      });
      s.store.addReminder('timer', 'x', s.now() + 1000, s.now());
      const sch = s.make();
      sch.start(s.now());
      expect(() => s.wake(1000)).not.toThrow();
      expect(s.live().at(-1)!.ms).toBe(SCHEDULER_ERROR_BACKOFF_MS);
    });

    it('changed() with a failing store does not throw', () => {
      const s = setup();
      const sch = s.make();
      sch.start(s.now());
      s.store.activeReminders = () => {
        throw new Error('disk full');
      };
      expect(() => sch.changed()).not.toThrow();
    });
  });
});
