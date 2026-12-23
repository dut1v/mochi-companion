import type { FrontSample } from '../events/event-loop';
import { AWAY_MS, dayKey, isLateNight } from '../events/presence-tracker';
import type { DayTally, DiaryStore } from './diary-store';
import { gameName, isGame, type ProgramInfo } from './game-name';

/** A longer gap between two samples is sleep or a hung timer: it does not count. */
export const STEP_MAX_MS = 10_000;
/** A gamepad does not reset the idle time, so a game counts longer than other programs, but not all night. */
export const GAME_IDLE_MAX_MS = 7_200_000;

export interface DayCounterDeps {
  store: Pick<DiaryStore, 'day' | 'touch'>;
  games(): readonly string[]; // the user's list from quiet mode, exe names
  programOf(pid: number): ProgramInfo | null;
  date(): Date;
}

/** Counts what the diary may tell: time in games, time at the computer, touches, talks. No window titles, no texts. */
export class DayCounter {
  private lastAt: number | null = null;
  private readonly names = new Map<string, string>(); // exe (lower case) -> game name

  constructor(private readonly deps: DayCounterDeps) {}

  sample(s: FrontSample): void {
    const step = this.lastAt === null ? 0 : s.now - this.lastAt;
    this.lastAt = s.now;
    if (step <= 0 || step > STEP_MAX_MS) return;
    const game = s.front !== null && isGame(s.front.app, s.fullscreen, this.deps.games()) ? s.front : null;
    if (s.idleMs >= (game ? GAME_IDLE_MAX_MS : AWAY_MS)) return;
    const now = this.deps.date();
    const day = this.today(now);
    day.activeMs += step;
    if (game) {
      const name = this.nameOf(game);
      day.games[name] = (day.games[name] ?? 0) + step;
    }
    if (isLateNight(now)) day.lateUntil = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
    this.deps.store.touch();
  }

  pet(): void {
    this.count((d) => (d.pets += 1));
  }

  poke(): void {
    this.count((d) => (d.pokes += 1));
  }

  chat(): void {
    this.count((d) => (d.chats += 1));
  }

  outfit(name: string): void {
    this.count((d) => (d.outfit = name));
  }

  private count(change: (d: DayTally) => void): void {
    change(this.today(this.deps.date()));
    this.deps.store.touch();
  }

  private today(now: Date): DayTally {
    return this.deps.store.day(dayKey(now));
  }

  private nameOf(front: { app: string; pid: number }): string {
    const key = front.app.toLowerCase();
    let name = this.names.get(key);
    if (name === undefined) {
      name = gameName(this.deps.programOf(front.pid) ?? { path: front.app, product: null });
      this.names.set(key, name);
    }
    return name;
  }
}
