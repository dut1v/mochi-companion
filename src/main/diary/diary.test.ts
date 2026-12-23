import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatChunk } from '../../shared/types';
import type { PcEvent } from '../events/types';
import { WORDS } from '../personality';
import { createDiary, type DiaryDeps } from './diary';
import { openDiaryStore } from './diary-store';

const GOOD = 'They petted me today and I pretended to hate it. I hope it happens again. Do not tell anyone.';
let dir: string;
let path: string;
let now: Date;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mochi-diary-'));
  path = join(dir, 'diary.json');
  now = new Date(2026, 11, 23, 20, 0);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function make(over: Partial<DiaryDeps> = {}) {
  const deps = {
    path,
    chat: vi.fn(async function* (): AsyncGenerator<ChatChunk> {
      yield { type: 'text', delta: GOOD };
    }),
    games: () => [],
    programOf: () => null,
    date: () => now,
    idle: vi.fn(() => true),
    modelLoaded: vi.fn(async () => true),
    mayTalk: vi.fn(() => true),
    voice: () => WORDS.tsundere.diary,
    speak: vi.fn(async (_e: PcEvent) => true),
    onPage: vi.fn(),
    log: vi.fn()
  };
  return { deps, diary: createDiary({ ...deps, ...over }) };
}
const nextDay = (): void => void (now = new Date(2026, 11, 24, 9, 0));

describe('createDiary', () => {
  it('a day is written after 05:00, and what was counted is saved every minute', async () => {
    const { diary, deps } = make();
    diary.counter.pet();
    await diary.tick();
    expect(deps.chat).not.toHaveBeenCalled();
    expect(openDiaryStore(path, () => {}).day('2026-12-23').pets).toBe(1);
    nextDay();
    await diary.tick();
    expect(diary.keeper.view().pages).toEqual([{ day: '2026-12-23', text: GOOD }]);
    expect(deps.onPage).toHaveBeenCalledTimes(1);
  });

  it('writes only when nothing is going on and the model is loaded', async () => {
    const { diary, deps } = make();
    diary.counter.pet();
    nextDay();
    deps.idle.mockReturnValue(false);
    await diary.tick();
    expect(deps.modelLoaded).not.toHaveBeenCalled(); // not even a question to Ollama
    deps.idle.mockReturnValue(true);
    deps.modelLoaded.mockResolvedValue(false);
    await diary.tick();
    deps.idle.mockReset().mockReturnValueOnce(true).mockReturnValue(false); // a talk began during the check
    deps.modelLoaded.mockResolvedValue(true);
    await diary.tick();
    expect(deps.chat).not.toHaveBeenCalled();
  });

  it('she catches the user reading once a day', async () => {
    const { diary, deps } = make();
    await diary.opened();
    expect(deps.speak).not.toHaveBeenCalled(); // nothing to read yet
    diary.counter.pet();
    nextDay();
    await diary.tick();
    await diary.opened();
    await diary.opened();
    expect(deps.speak).toHaveBeenCalledTimes(1);
    expect(deps.speak).toHaveBeenCalledWith({ kind: 'diary-open' });
  });

  it('a reaction that was not said does not count', async () => {
    const { diary, deps } = make();
    diary.counter.pet();
    nextDay();
    await diary.tick();
    deps.mayTalk.mockReturnValue(false);
    await diary.opened();
    expect(deps.speak).not.toHaveBeenCalled();
    deps.mayTalk.mockReturnValue(true);
    deps.speak.mockResolvedValueOnce(false);
    await diary.opened();
    deps.speak.mockRejectedValueOnce(new Error('x'));
    await diary.opened();
    await diary.opened();
    await diary.opened();
    expect(deps.speak).toHaveBeenCalledTimes(3);
  });

  it('pausing drops a page in the middle; the day is written later', async () => {
    const { diary } = make({
      chat: async function* (_m, signal) {
        yield { type: 'text', delta: GOOD };
        await new Promise<void>((r) => signal.addEventListener('abort', () => r()));
      }
    });
    diary.counter.pet();
    nextDay();
    const ticking = diary.tick();
    await new Promise((r) => setTimeout(r, 5));
    diary.keeper.pause();
    await ticking;
    expect(diary.keeper.view()).toMatchObject({ pages: [], waiting: '2026-12-23' });
  });

  it('closing saves the last counts', () => {
    const { diary } = make();
    diary.counter.poke();
    diary.close();
    expect(readFileSync(path, 'utf8')).toContain('"pokes":1');
  });
});
