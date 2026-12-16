import type { Notice } from '../../shared/types';
import { noticeReminder } from '../../shared/notices';
import { formatDue } from '../tools/reminders';
import type { MemoryStore, Reminder } from './memory-store';

export const REMINDER_RETRY_MS = 1000;
/** One timer waits at most this long: setTimeout overflows past ~24.8 days and drifts across PC sleep. */
export const SCHEDULER_MAX_WAIT_MS = 60_000;
/** Delivered this long after its time (user was away, PC asleep) counts as missed. */
export const MISSED_AFTER_MS = 120_000;

export interface ReminderSchedulerDeps {
  store: MemoryStore;
  now(): number;
  setTimer(ms: number, cb: () => void): () => void;
  canDeliver(): boolean; // no user turn running, user not away, screen not locked
  deliver(n: Notice, r: Reminder): void; // the notice (+ quiet-mode peek) and the history line
  log(line: string): void;
}

export class ReminderScheduler {
  private cancel: (() => void) | null = null;
  private startedAt = 0;
  private running = false;

  constructor(private readonly deps: ReminderSchedulerDeps) {}

  /** Reminders due before startedAt came due while the app was off: they are delivered as missed. */
  start(startedAt: number): void {
    this.startedAt = startedAt;
    this.running = true;
    this.fire();
  }

  changed(): void {
    if (this.running) this.arm();
  }

  stop(): void {
    this.running = false;
    this.clear();
  }

  private clear(): void {
    this.cancel?.();
    this.cancel = null;
  }

  private wait(ms: number): void {
    this.clear();
    this.cancel = this.deps.setTimer(ms, () => {
      this.cancel = null;
      if (this.running) this.fire();
    });
  }

  private arm(): void {
    const next = this.deps.store.activeReminders()[0];
    if (!next) return this.clear();
    this.wait(Math.min(Math.max(next.dueAt - this.deps.now(), 0), SCHEDULER_MAX_WAIT_MS));
  }

  private fire(): void {
    const { store, log } = this.deps;
    for (const r of store.activeReminders()) {
      if (r.dueAt > this.deps.now()) break;
      if (!this.deps.canDeliver()) return this.wait(REMINDER_RETRY_MS);
      const now = this.deps.now();
      const missed = r.dueAt < this.startedAt || now - r.dueAt >= MISSED_AFTER_MS;
      try {
        this.deps.deliver(noticeReminder(r, missed ? formatDue(r.dueAt, new Date(now)) : null), r);
        log(`[reminder] delivered #${r.id}${missed ? ' (missed)' : ''}`);
      } catch (e) {
        // still complete it below: a failing delivery must not loop forever
        log(`[reminder] delivery failed: ${e instanceof Error ? e.message : String(e)}`);
      }
      store.completeReminder(r.id, now);
    }
    this.arm();
  }
}
