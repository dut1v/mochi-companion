import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrontSample } from '../events/event-loop';
import { DayCounter, GAME_IDLE_MAX_MS, STEP_MAX_MS } from './day-counter';
import { openDiaryStore, type DiaryStore } from './diary-store';

const GAME = { app: 'Hades.exe', pid: 7 };
let dir: string;
let store: DiaryStore;
let clock: Date;
let games: string[];
const programOf = vi.fn((_pid: number): { path: string; product: string | null } | null => ({ path: 'D:\\Hades.exe', product: 'Hades' }));
let counter: DayCounter;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mochi-counter-'));
  store = openDiaryStore(join(dir, 'diary.json'), () => {});
  clock = new Date(2026, 11, 23, 20, 0, 0);
  games = [];
  programOf.mockClear();
  counter = new DayCounter({ store, games: () => games, programOf, date: () => clock });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Polls every 1.5 s for `ms`. */
function run(ms: number, s: Partial<FrontSample> = {}): void {
  const end = clock.getTime() + ms;
  while (clock.getTime() < end) {
    clock = new Date(clock.getTime() + 1500);
    counter.sample({ now: clock.getTime(), idleMs: 0, front: null, fullscreen: false, ...s });
  }
}
const today = () => store.day('2026-12-23');

describe('DayCounter', () => {
  it('adds up the time in a game and at the computer', () => {
    run(60_000, { front: GAME, fullscreen: true });
    run(30_000, { front: { app: 'Code.exe', pid: 8 } });
    expect(today().games).toEqual({ Hades: 58_500 }); // the first sample only starts the clock
    expect(today().activeMs).toBe(88_500);
  });

  it('asks for the name of a program once', () => {
    run(10_000, { front: GAME, fullscreen: true });
    run(3_000);
    run(10_000, { front: { app: 'HADES.EXE', pid: 99 }, fullscreen: true });
    expect(programOf).toHaveBeenCalledTimes(1);
  });

  it('falls back to the file name when the program cannot be read', () => {
    programOf.mockReturnValueOnce(null);
    run(10_000, { front: { app: 'StarHarborClient-Win64-Shipping.exe', pid: 7 }, fullscreen: true });
    expect(Object.keys(today().games)).toEqual(['Star Harbor']);
  });

  it('a pause between two samples (sleep, a hung timer) does not count', () => {
    run(15_000, { front: GAME, fullscreen: true });
    const before = today().games['Hades'];
    clock = new Date(clock.getTime() + STEP_MAX_MS + 1);
    counter.sample({ now: clock.getTime(), idleMs: 0, front: GAME, fullscreen: true });
    expect(today().games['Hades']).toBe(before);
  });

  it('does not count the clock going back', () => {
    run(15_000);
    const before = today().activeMs;
    counter.sample({ now: clock.getTime() - 3_600_000, idleMs: 0, front: null, fullscreen: false });
    expect(today().activeMs).toBe(before);
  });

  it('counts no time while the user is away', () => {
    run(1500);
    run(30_000, { idleMs: 300_000 });
    expect(today().activeMs).toBe(0);
  });

  it('a game goes on without keyboard and mouse (gamepad), but not all night', () => {
    run(1500);
    run(30_000, { idleMs: 3_600_000, front: GAME, fullscreen: true });
    expect(today().games['Hades']).toBe(30_000);
    expect(today().activeMs).toBe(30_000);
    run(30_000, { idleMs: GAME_IDLE_MAX_MS, front: GAME, fullscreen: true });
    expect(today().games['Hades']).toBe(30_000);
  });

  it('counts a windowed game from the list of games', () => {
    games = ['hades.exe'];
    run(10_500, { front: GAME });
    expect(today().games['Hades']).toBe(9_000);
  });

  it('remembers how late it got, only after 01:00 and only while active', () => {
    clock = new Date(2026, 11, 24, 0, 40);
    run(60_000);
    expect(today().lateUntil).toBeNull();
    clock = new Date(2026, 11, 24, 1, 29, 58);
    run(6_000);
    expect(today().lateUntil).toBe('1:30');
    clock = new Date(2026, 11, 24, 3, 0);
    run(6_000, { idleMs: 600_000 });
    expect(today().lateUntil).toBe('1:30');
  });

  it('a new day starts at 05:00', () => {
    clock = new Date(2026, 11, 24, 4, 59, 0);
    run(120_000);
    expect(store.day('2026-12-23').activeMs).toBeGreaterThan(50_000);
    expect(store.day('2026-12-24').activeMs).toBeGreaterThan(50_000);
  });

  it('counts pets, pokes, talks and the outfit', () => {
    counter.pet();
    counter.pet();
    counter.poke();
    counter.chat();
    counter.outfit('Sakura');
    counter.outfit('Sailor uniform');
    expect(today()).toMatchObject({ pets: 2, pokes: 1, chats: 1, outfit: 'Sailor uniform' });
    store.flush();
    expect(openDiaryStore(join(dir, 'diary.json'), () => {}).day('2026-12-23')).toMatchObject({ pets: 2, outfit: 'Sailor uniform' });
  });

  it('a day that is already closed is not opened again', () => {
    store.closeDay('2026-12-23');
    counter.pet();
    expect(today()).toMatchObject({ pets: 1, closed: true });
  });
});
