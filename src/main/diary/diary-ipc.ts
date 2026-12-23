import { IPC } from '../../shared/ipc';
import type { DiaryView } from '../../shared/types';
import type { IpcLike } from '../settings/settings-ipc';
import { isDay } from './diary-store';

export interface DiaryIpcDeps {
  view(): DiaryView;
  /** Asks first. null: the user kept the page. */
  tear(day: string): Promise<DiaryView | null>;
}

/** Registered once. Answers only the currently open diary window (`sender()` is its webContents or null). */
export function registerDiaryIpc(ipc: Pick<IpcLike, 'handle'>, sender: () => unknown | null, deps: DiaryIpcDeps): void {
  const handle = (ch: string, fn: (...a: unknown[]) => unknown): void =>
    ipc.handle(ch, async (e, ...a) => {
      const s = sender();
      if (s === null || s === undefined || e.sender !== s) throw new Error('not allowed');
      return fn(...a);
    });
  handle(IPC.diaryGet, () => deps.view());
  handle(IPC.diaryTear, (day) => {
    if (!isDay(day)) throw new Error('no such page');
    return deps.tear(day);
  });
}
