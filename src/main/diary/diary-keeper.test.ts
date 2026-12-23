import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatChunk, ChatMessage } from '../../shared/types';
import { WORDS } from '../personality';
import { DiaryKeeper, RETRY_MS, WRITE_TIMEOUT_MS } from './diary-keeper';
import { openDiaryStore, type DiaryStore } from './diary-store';

const HOUR = 3_600_000;
const GOOD = 'They petted me today and I pretended to hate it. I hope it happens again. Do not tell anyone.';
const TODAY = '2026-12-23';

let dir: string;
let store: DiaryStore;
let replies: (string | Error)[];
let asked: ChatMessage[][];
let now: number;
let allowed: boolean;
let lines: string[];
let keeper: DiaryKeeper;
let changed: number;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mochi-keeper-'));
  store = openDiaryStore(join(dir, 'diary.json'), () => {});
  replies = [];
  asked = [];
  now = 1_000_000;
  allowed = true;
  lines = [];
  changed = 0;
  keeper = make(async function* (messages) {
    asked.push(messages);
    const r = replies.shift() ?? GOOD;
    if (r instanceof Error) throw r;
    for (const word of r.split(/(?= )/)) yield { type: 'text', delta: word };
  });
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

function make(chat: (m: ChatMessage[], signal: AbortSignal) => AsyncIterable<ChatChunk>): DiaryKeeper {
  return new DiaryKeeper({ store, chat, today: () => TODAY, now: () => now, voice: () => WORDS.tsundere.diary, canWrite: async () => allowed, onPage: () => changed++, log: (l) => lines.push(l) });
}
const petted = (day: string): void => void Object.assign(store.day(day), { activeMs: HOUR, pets: 2 });
const written = (): string[] => store.pages().map((p) => p.day);

describe('DiaryKeeper writes', () => {
  it('a page about a past day, never about today', async () => {
    petted('2026-12-22');
    petted(TODAY);
    await keeper.writeDue();
    await keeper.writeDue();
    expect(store.pages()).toEqual([{ day: '2026-12-22', text: GOOD }]);
    expect(asked).toHaveLength(1);
    expect(asked[0][1].content).toContain('petted me 2 times');
    expect(changed).toBe(1);
  });

  it('saves the page at once', async () => {
    petted('2026-12-22');
    await keeper.writeDue();
    expect(readFileSync(join(dir, 'diary.json'), 'utf8')).toContain('pretended to hate it');
  });

  it('one page at a time, the oldest first; days with nothing in them are closed without the model', async () => {
    petted('2026-12-22');
    petted('2026-12-18');
    store.day('2026-12-17').activeMs = 60_000;
    await keeper.writeDue();
    expect(written()).toEqual(['2026-12-18']);
    expect(store.day('2026-12-17').closed).toBe(true);
    await keeper.writeDue();
    expect(written()).toEqual(['2026-12-18', '2026-12-22']);
    expect(asked).toHaveLength(2);
  });

  it('nothing while she may not write (quiet mode, a talk, no model); the day waits', async () => {
    petted('2026-12-22');
    allowed = false;
    await keeper.writeDue();
    expect(asked).toEqual([]);
    expect(store.day('2026-12-22').closed).toBe(false);
    allowed = true;
    await keeper.writeDue();
    expect(written()).toEqual(['2026-12-22']);
  });

  it('tries again when a page does not keep to the facts', async () => {
    petted('2026-12-22');
    replies = ['They petted me 40 times today, and I hated every single one of them.', `[happy] ${GOOD}`];
    await keeper.writeDue();
    expect(store.pages()[0].text).toBe(GOOD);
    expect(lines).toContain('[diary] a page was not accepted: number 40');
  });

  it('writes the plain page after three pages that do not', async () => {
    petted('2026-12-22');
    replies = ['Hm.', 'Мне понравилось, что меня погладили сегодня два раза.', 'I missed you so much today, and I will not say it out loud.'];
    await keeper.writeDue();
    expect(asked).toHaveLength(3);
    expect(store.pages()[0].text).toContain('petted me 2 times');
  });

  it('a day waits when the model fails, and is tried again only after a pause', async () => {
    petted('2026-12-22');
    replies = [new Error('fetch failed http://127.0.0.1')];
    await keeper.writeDue();
    expect(written()).toEqual([]);
    await keeper.writeDue();
    expect(asked).toHaveLength(1);
    now += RETRY_MS;
    await keeper.writeDue();
    expect(written()).toEqual(['2026-12-22']);
  });

  it('an empty answer is a failure of the model, not a page', async () => {
    petted('2026-12-22');
    replies = [''];
    await keeper.writeDue();
    expect(asked).toHaveLength(1);
    expect(store.day('2026-12-22').closed).toBe(false);
  });

  it('gives up on a silent model', async () => {
    vi.useFakeTimers();
    petted('2026-12-22');
    let aborted = false;
    keeper = make(async function* (_m, signal) {
      await new Promise<void>((r) => signal.addEventListener('abort', () => r()));
      aborted = true;
    });
    const done = keeper.writeDue();
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS);
    await done;
    expect(aborted).toBe(true);
    expect(written()).toEqual([]);
  });

  it('stops a model that never ends', async () => {
    petted('2026-12-22');
    let words = 0;
    keeper = make(async function* () {
      for (;;) {
        words++;
        yield { type: 'text', delta: 'I waited for them. ' };
      }
    });
    await keeper.writeDue();
    expect(words).toBeLessThan(500);
    expect(written()).toEqual(['2026-12-22']); // the plain page
  });

  it('a second call while she writes does nothing', async () => {
    petted('2026-12-22');
    await Promise.all([keeper.writeDue(), keeper.writeDue()]);
    expect(asked).toHaveLength(1);
  });

  it('never logs what the page or the facts say', async () => {
    Object.assign(store.day('2026-12-22'), { activeMs: HOUR, games: { Hades: HOUR }, pets: 1 });
    replies = ['They played Hades for 9 hours and I was not worried at all, not even a bit.', new Error('secret host')];
    await keeper.writeDue();
    now += RETRY_MS;
    await keeper.writeDue();
    expect(lines).toContain('[diary] page for 2026-12-22 written (3 facts)');
    expect(lines.join('\n')).not.toMatch(/Hades|petted|secret host/);
  });
});

describe('DiaryKeeper forgets', () => {
  it('clearing the diary while she writes: the page does not come back', async () => {
    petted('2026-12-22');
    let signal: AbortSignal | undefined;
    keeper = make(async function* (_m, s) {
      signal = s;
      yield { type: 'text', delta: GOOD };
      keeper.clear();
      yield { type: 'text', delta: ' ' };
    });
    await keeper.writeDue();
    expect(signal!.aborted).toBe(true);
    expect(store.pages()).toEqual([]);
    expect(store.days().size).toBe(0);
    expect(readFileSync(join(dir, 'diary.json'), 'utf8')).not.toContain('petted');
  });

  it('clearing the diary while she looks whether she may write: nothing is written', async () => {
    petted('2026-12-22');
    keeper = new DiaryKeeper({
      store, today: () => TODAY, now: () => now, log: () => {}, voice: () => WORDS.tsundere.diary,
      chat: async function* () { yield { type: 'text', delta: GOOD }; },
      canWrite: async () => { keeper.clear(); return true; }
    });
    await keeper.writeDue();
    expect(store.pages()).toEqual([]);
  });

  it('a torn page is gone from the disk and is not written again', async () => {
    petted('2026-12-22');
    await keeper.writeDue();
    expect(keeper.tear('2026-12-22').pages).toEqual([]);
    expect(readFileSync(join(dir, 'diary.json'), 'utf8')).not.toContain('pretended');
    await keeper.writeDue();
    expect(asked).toHaveLength(1);
  });
});

describe('DiaryKeeper shows', () => {
  it('the pages, and a day that still waits', async () => {
    expect(keeper.view()).toEqual({ pages: [], waiting: null, persistent: true });
    petted(TODAY);
    store.day('2026-12-21').activeMs = 60_000;
    expect(keeper.view().waiting).toBeNull();
    petted('2026-12-22');
    expect(keeper.view().waiting).toBe('2026-12-22');
    await keeper.writeDue();
    expect(keeper.view()).toEqual({ pages: [{ day: '2026-12-22', text: GOOD }], waiting: null, persistent: true });
  });

  it('she catches the user once a day, and only if there is something to read', () => {
    expect(keeper.shouldCatch()).toBe(false);
    store.addPage('2026-12-22', GOOD);
    expect(keeper.shouldCatch()).toBe(true);
    keeper.caught();
    expect(keeper.shouldCatch()).toBe(false);
    store.peekedOn = '2026-12-22';
    expect(keeper.shouldCatch()).toBe(true);
  });

  it('a page is new until the diary was read, and stays read after a restart', () => {
    expect(keeper.newPage).toBe(false);
    store.addPage('2026-12-21', 'One.');
    expect(keeper.newPage).toBe(true);
    keeper.read();
    expect(keeper.newPage).toBe(false);
    store.addPage('2026-12-22', 'Two.');
    expect(keeper.newPage).toBe(true);
    expect(keeper.read().pages).toHaveLength(2);
    store.flush();
    expect(openDiaryStore(join(dir, 'diary.json'), () => {}).readTo).toBe('2026-12-22');
  });

  it('tearing out the newest page does not make an older one new, burning the diary starts over', () => {
    store.addPage('2026-12-20', 'One.');
    store.addPage('2026-12-21', 'Two.');
    keeper.read();
    keeper.tear('2026-12-21');
    keeper.read();
    expect(keeper.newPage).toBe(false);
    expect(store.readTo).toBe('2026-12-21');
    keeper.clear();
    expect(keeper.newPage).toBe(false);
    store.addPage('2026-12-21', 'Three.');
    expect(keeper.newPage).toBe(true);
  });
});
