import type { ChatFn } from '../../shared/types';
import { dayKey } from '../events/presence-tracker';
import type { PcEvent } from '../events/types';
import { DayCounter } from './day-counter';
import { DiaryKeeper } from './diary-keeper';
import { openDiaryStore } from './diary-store';
import type { ProgramInfo } from './game-name';
import type { DiaryVoice } from './page-text';

export const TICK_MS = 60_000;

export interface DiaryDeps {
  path: string; // its own file: an older Mochi must still be able to open her memory
  chat: ChatFn;
  games(): readonly string[];
  programOf(pid: number): ProgramInfo | null;
  date(): Date;
  /** No quiet mode and no talk going on: she may use the model for herself. */
  idle(): boolean;
  modelLoaded(): Promise<boolean>;
  /** She may say something now (same switches as for touches). */
  mayTalk(): boolean;
  speak(e: PcEvent): Promise<boolean>;
  voice(): DiaryVoice;
  onPage(): void;
  log(line: string): void;
}

export interface Diary {
  counter: DayCounter;
  keeper: DiaryKeeper;
  /** Every minute: writes a page if one is due and saves the counts. */
  tick(): Promise<void>;
  /** The user opened the diary: she may catch them reading. */
  opened(): Promise<void>;
  close(): void;
}

export function createDiary(d: DiaryDeps): Diary {
  const store = openDiaryStore(d.path, d.log);
  const counter = new DayCounter({ store, games: d.games, programOf: d.programOf, date: d.date });
  const keeper = new DiaryKeeper({
    store,
    chat: d.chat,
    today: () => dayKey(d.date()),
    now: () => d.date().getTime(),
    canWrite: async () => d.idle() && (await d.modelLoaded()) && d.idle(),
    voice: d.voice,
    onPage: d.onPage,
    log: d.log
  });
  return {
    counter,
    keeper,
    async tick() {
      store.flush();
      await keeper.writeDue();
    },
    async opened() {
      if (!keeper.shouldCatch() || !d.mayTalk()) return;
      try {
        if (await d.speak({ kind: 'diary-open' })) keeper.caught();
      } catch {
        d.log('[diary] the reaction to reading failed');
      }
    },
    close() {
      keeper.pause();
      store.flush();
    }
  };
}
