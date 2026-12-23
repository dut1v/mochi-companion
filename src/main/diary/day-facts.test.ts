import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BUILT_IN } from '../../shared/personalities';
import { WORDS } from '../personality';
import { dayFacts, span } from './day-facts';
import { pageProblem, plainPage } from './page-text';
import { openDiaryStore, type DayTally, type DiaryStore } from './diary-store';

const MIN = 60_000;
const HOUR = 60 * MIN;
let dir: string;
let store: DiaryStore;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mochi-facts-'));
  store = openDiaryStore(join(dir, 'diary.json'), () => {});
  store.addPage('2026-12-20', 'An older page.'); // not the first page any more
  put('2026-12-22', { activeMs: HOUR, closed: true });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function put(day: string, t: Partial<DayTally>): void {
  Object.assign(store.day(day), t);
}
const notes = (t: Partial<DayTally>, day = '2026-12-23'): string[] => {
  put(day, t);
  return dayFacts(day, store).map((f) => f.note);
};

describe('span', () => {
  it.each([
    [10 * MIN, '10 minutes'],
    [43 * MIN, '45 minutes'],
    [58 * MIN, '1 hour'],
    [HOUR, '1 hour'],
    [HOUR + 12 * MIN, '1 hour 10 minutes'],
    [3 * HOUR + 38 * MIN, '3 hours 40 minutes'],
    [5 * HOUR + 57 * MIN, '6 hours']
  ])('%i is %s', (ms, text) => expect(span(ms)).toBe(text));
});

describe('dayFacts', () => {
  it('tells the main game, the touches and the late hour', () => {
    store.firstSeen('Hades', '2026-12-01');
    expect(notes({ activeMs: 5 * HOUR, games: { Hades: 3 * HOUR + 40 * MIN }, pets: 2, lateUntil: '1:30' })).toEqual([
      'My human played Hades for 3 hours 40 minutes.',
      'My human petted me 2 times.',
      'My human was still at the computer at 1:30 at night.'
    ]);
  });

  it('a new game is new only once', () => {
    expect(notes({ activeMs: HOUR, games: { Celeste: HOUR } })[0]).toBe('My human played Celeste for 1 hour. I have never written about this game before.');
    expect(notes({ activeMs: HOUR, games: { Celeste: HOUR } })[0]).toContain('never written'); // asking twice changes nothing
    expect(notes({ activeMs: HOUR, games: { Celeste: HOUR } }, '2026-12-24')[0]).toBe('My human played Celeste for 1 hour. It was day 2 of this game in a week.');
  });

  it('counts the days of a game in a row and in a week', () => {
    store.firstSeen('Hades', '2026-12-01');
    put('2026-12-21', { games: { Hades: HOUR }, activeMs: HOUR });
    put('2026-12-22', { games: { Hades: 20 * MIN } });
    expect(notes({ activeMs: HOUR, games: { Hades: HOUR } })[0]).toBe('My human played Hades for 1 hour. It was day 3 of this game in a row.');
    put('2026-12-22', { games: { Hades: 5 * MIN } }); // too short to count
    expect(notes({ activeMs: HOUR, games: { Hades: HOUR } })[0]).toBe('My human played Hades for 1 hour. It was day 2 of this game in a week.');
    put('2026-12-21', { games: {} });
    put('2026-12-16', { games: { Hades: HOUR } }); // a week and a day ago
    expect(notes({ activeMs: HOUR, games: { Hades: HOUR } })[0]).toBe('My human played Hades for 1 hour.');
  });

  it('does not call games new on the very first day', () => {
    store.clear();
    expect(notes({ activeMs: HOUR, games: { Hades: HOUR } })).toEqual(['This is the first page of my new diary.', 'My human played Hades for 1 hour.']);
  });

  it('a second game is told, a short look into a third is not', () => {
    for (const g of ['Hades', 'Celeste', 'Doom']) store.firstSeen(g, '2026-12-01');
    expect(notes({ activeMs: 90 * MIN, chats: 1, games: { Celeste: 30 * MIN, Hades: HOUR, Doom: 9 * MIN } })).toEqual([
      'My human played Hades for 1 hour.',
      'My human talked with me 1 time.',
      'My human also played Celeste for 30 minutes.'
    ]);
  });

  it('notices a return after two days away or more, also after a long time', () => {
    expect(notes({ activeMs: HOUR }, '2026-12-24')).toEqual(['My human was at the computer for 1 hour and played no games.']);
    expect(notes({ activeMs: HOUR }, '2026-12-27')[0]).toBe('My human came back. I had not seen them for 2 days.');
    expect(notes({ activeMs: HOUR }, '2027-01-26')[0]).toBe('My human came back. I had not seen them for 29 days.');
  });

  it('puts the outfit, both touches and the talks into words', () => {
    expect(notes({ activeMs: HOUR, outfit: 'Starry night', pets: 1, pokes: 7, chats: 12 })).toEqual([
      'My human picked an outfit for me and I wore it: "Starry night".',
      'My human petted me 1 time and poked me 7 times.',
      'My human talked with me 12 times.'
    ]);
  });

  it('has at most three facts about the user', () => {
    store.firstSeen('Hades', '2026-12-01');
    const all = notes({ activeMs: 9 * HOUR, games: { Hades: HOUR, Doom: HOUR }, pets: 1, pokes: 1, chats: 1, lateUntil: '2:05', outfit: 'Sakura' });
    expect(all).toHaveLength(3);
    expect(all.at(-1)).toBe('My human petted me 1 time and poked me 1 time.');
  });

  it('mentions silence only on a long day with little else to tell', () => {
    const silence = 'My human was busy and we did not talk.';
    expect(notes({ activeMs: 3 * HOUR })).toEqual(['My human was at the computer for 3 hours and played no games.', silence]);
    expect(notes({ activeMs: 3 * HOUR, pets: 1 })).not.toContain(silence);
    expect(notes({ activeMs: 3 * HOUR, chats: 1 })).not.toContain(silence);
    expect(notes({ activeMs: 5 * HOUR, lateUntil: '1:10' })).not.toContain(silence);
  });

  it('does not mention silence on a short day', () => {
    expect(notes({ activeMs: 40 * MIN })).toEqual(['My human was at the computer for 40 minutes and played no games.']);
  });

  it('has nothing to tell about a day with almost nothing in it', () => {
    expect(notes({ activeMs: 20 * MIN, games: { Hades: 4 * MIN } })).toEqual([]);
    expect(dayFacts('2026-12-31', store)).toEqual([]);
    expect(store.days().has('2026-12-31')).toBe(false);
  });

  it('a short day with a single touch is worth a page', () => {
    expect(notes({ activeMs: 5 * MIN, pets: 1 })).toEqual(['My human petted me 1 time.']);
  });
});

describe('the page without a model', () => {
  it.each(BUILT_IN)('passes the check for the model on every kind of day: %s', (id) => {
    const days: Partial<DayTally>[] = [
      { activeMs: 9 * HOUR, games: { Hades: HOUR, Doom: 20 * MIN }, chats: 3 },
      { activeMs: 9 * HOUR, outfit: 'Starry night', pets: 1, pokes: 14, lateUntil: '4:09' },
      { activeMs: 3 * HOUR },
      { activeMs: MIN, pokes: 1 },
      { activeMs: 9 * HOUR, games: { Hades: HOUR, Doom: 20 * MIN }, outfit: 'Black with a red bow' }
    ];
    for (const [i, t] of days.entries()) {
      const day = `2027-01-${String(10 + i * 4).padStart(2, '0')}`; // three days away before each
      put(day, t);
      const facts = dayFacts(day, store);
      expect(facts.length).toBeGreaterThan(0);
      const page = plainPage(day, facts, WORDS[id].diary);
      expect([pageProblem(page, facts), page]).toEqual([null, expect.any(String)]);
    }
  });
});
