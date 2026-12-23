import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** What was counted on one day (from 05:00 to 05:00). */
export interface DayTally {
  activeMs: number;
  games: Record<string, number>; // name -> ms in front
  pets: number;
  pokes: number;
  chats: number;
  lateUntil: string | null; // '1:30': last seen active after 01:00
  outfit: string | null; // put on this day
  closed: boolean; // written, skipped or torn out: never written again
}
export interface DiaryPage {
  day: string; // 'YYYY-MM-DD'
  text: string;
}

export interface DiaryStore {
  readonly persistent: boolean; // false: nothing is saved to the disk
  /** The tally of a day, a new empty one if there is none. Call touch() after changing it. */
  day(key: string): DayTally;
  days(): ReadonlyMap<string, DayTally>;
  touch(): void;
  /** The day a game was first counted; remembers `day` for a game that is new. */
  firstSeen(game: string, day: string): string;
  pages(): DiaryPage[]; // oldest first
  addPage(day: string, text: string): void; // also closes the day
  closeDay(day: string): void;
  tear(day: string): boolean;
  /** The last day she caught the user reading. */
  peekedOn: string | null;
  /** The newest page the user has had open. */
  readTo: string | null;
  clear(): void;
  /** Saves if something changed. Never throws. */
  flush(): void;
}

const VERSION = 1;
/** So many closed tallies are kept: "third day this week" and "back after 20 days" need the last ones. */
export const KEEP_DAYS = 14;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0);
const ms = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

export const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v);
const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / 86_400_000;
/** Whole days from `a` to `b`. */
export const daysBetween = (a: string, b: string): number => Math.round(dayNumber(b) - dayNumber(a));

const emptyDay = (): DayTally => ({ activeMs: 0, games: {}, pets: 0, pokes: 0, chats: 0, lateUntil: null, outfit: null, closed: false });

function readDay(v: Obj): DayTally {
  const games: Record<string, number> = {};
  if (isObj(v.games)) for (const [name, t] of Object.entries(v.games)) if (ms(t) > 0) games[name] = ms(t);
  return {
    activeMs: ms(v.activeMs),
    games,
    pets: count(v.pets),
    pokes: count(v.pokes),
    chats: count(v.chats),
    lateUntil: text(v.lateUntil),
    outfit: text(v.outfit),
    closed: v.closed === true
  };
}

export function openDiaryStore(path: string, log: (line: string) => void): DiaryStore {
  const days = new Map<string, DayTally>();
  const seen = new Map<string, string>();
  let pages: DiaryPage[] = [];
  let peekedOn: string | null = null;
  let readTo: string | null = null;
  let persistent = true;
  let dirty = false;
  let saveFailed = false;

  const load = (): void => {
    let raw: string;
    try {
      raw = readFileSync(path, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
      persistent = false; // it is there but cannot be read: do not write over it
      log('[diary] the diary file cannot be read, nothing will be saved');
      return;
    }
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
    if (!isObj(data) || typeof data.version !== 'number') {
      try {
        renameSync(path, `${path}.broken-${Date.now()}`);
        log('[diary] the diary file was broken, moved aside and started fresh');
      } catch {
        persistent = false;
        log('[diary] the diary file is broken and could not be moved, nothing will be saved');
      }
      return;
    }
    if (data.version > VERSION) {
      persistent = false;
      log('[diary] the diary file is from a newer version, nothing will be saved');
      return;
    }
    if (isObj(data.days)) for (const [key, v] of Object.entries(data.days)) if (isDay(key) && isObj(v)) days.set(key, readDay(v));
    if (isObj(data.seen)) for (const [name, day] of Object.entries(data.seen)) if (isDay(day)) seen.set(name, day);
    if (Array.isArray(data.pages)) {
      for (const p of data.pages) if (isObj(p) && isDay(p.day) && text(p.text) !== null) pages.push({ day: p.day, text: p.text as string });
      sortPages();
    }
    peekedOn = isDay(data.peekedOn) ? data.peekedOn : null;
    readTo = isDay(data.readTo) ? data.readTo : null;
  };

  function sortPages(): void {
    pages.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  }
  const day = (key: string): DayTally => {
    let d = days.get(key);
    if (!d) days.set(key, (d = emptyDay()));
    return d;
  };
  const prune = (): void => {
    const closed = [...days].filter(([, d]) => d.closed).map(([key]) => key).sort();
    for (const key of closed.slice(0, -KEEP_DAYS)) days.delete(key);
  };

  load();
  return {
    get persistent() {
      return persistent;
    },
    day,
    days: () => days,
    touch() {
      dirty = true;
    },
    firstSeen(game, on) {
      const known = seen.get(game);
      if (known !== undefined) return known;
      seen.set(game, on);
      dirty = true;
      return on;
    },
    pages: () => pages.map((p) => ({ ...p })),
    addPage(on, body) {
      pages = pages.filter((p) => p.day !== on);
      pages.push({ day: on, text: body });
      sortPages();
      day(on).closed = true;
      dirty = true;
    },
    closeDay(on) {
      day(on).closed = true;
      dirty = true;
    },
    tear(on) {
      const left = pages.filter((p) => p.day !== on);
      if (left.length === pages.length) return false;
      pages = left;
      dirty = true;
      return true;
    },
    get peekedOn() {
      return peekedOn;
    },
    set peekedOn(v) {
      peekedOn = v;
      dirty = true;
    },
    get readTo() {
      return readTo;
    },
    set readTo(v) {
      readTo = v;
      dirty = true;
    },
    clear() {
      days.clear();
      seen.clear();
      pages = [];
      peekedOn = null;
      readTo = null;
      dirty = true;
    },
    flush() {
      if (!dirty || !persistent) return;
      prune();
      const body = JSON.stringify({ version: VERSION, days: Object.fromEntries(days), pages, seen: Object.fromEntries(seen), peekedOn, readTo });
      try {
        mkdirSync(dirname(path), { recursive: true });
        const tmp = `${path}.tmp`;
        writeFileSync(tmp, body, 'utf8');
        renameSync(tmp, path);
        dirty = false;
        saveFailed = false;
      } catch (err) {
        if (!saveFailed) log(`[diary] could not be saved: ${(err as NodeJS.ErrnoException).code ?? 'error'}`); // the message would hold the path
        saveFailed = true;
      }
    }
  };
}
