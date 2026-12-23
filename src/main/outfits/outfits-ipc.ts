import { IPC } from '../../shared/ipc';
import { isOutfit, type Outfit } from '../../shared/outfits';
import type { OutfitsView } from '../../shared/types';
import type { IpcLike } from '../settings/settings-ipc';

export interface OutfitsIpcDeps {
  view(): OutfitsView;
  /** She puts it on and it is saved. Returns what went wrong, or null. */
  wear(outfit: Outfit): string | null;
}

/** Registered once. Answers only the currently open Outfits window (`sender()` is its webContents or null). */
export function registerOutfitsIpc(ipc: Pick<IpcLike, 'handle'>, sender: () => unknown | null, deps: OutfitsIpcDeps): void {
  const handle = (ch: string, fn: (...a: unknown[]) => unknown): void =>
    ipc.handle(ch, async (e, ...a) => {
      const s = sender();
      if (s === null || s === undefined || e.sender !== s) throw new Error('not allowed');
      return fn(...a);
    });
  handle(IPC.outfitsGet, () => deps.view());
  handle(IPC.outfitsWear, (outfit) => {
    if (!isOutfit(outfit)) throw new Error('no such outfit');
    return deps.wear(outfit);
  });
}
