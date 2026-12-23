import { IPC } from '../../shared/ipc';
import type { MenuView } from '../../shared/types';
import type { IpcLike } from '../settings/settings-ipc';

const MAX_HEIGHT = 2000;

export interface MenuIpcDeps {
  view(): MenuView;
  run(command: unknown): 'stay' | 'close';
  /** The page is drawn and this high: it can be put in its place and shown. */
  show(height: number): void;
  close(): void;
}

/** Registered once. Answers only the menu that is open now (`sender()` is its webContents or null). */
export function registerMenuIpc(ipc: IpcLike, sender: () => unknown | null, deps: MenuIpcDeps): void {
  const mine = (e: { sender: unknown }): boolean => {
    const s = sender();
    return s !== null && s !== undefined && e.sender === s;
  };
  const handle = (ch: string, fn: (...a: unknown[]) => unknown): void =>
    ipc.handle(ch, async (e, ...a) => {
      if (!mine(e)) throw new Error('not allowed');
      return fn(...a);
    });
  handle(IPC.menuGet, () => deps.view());
  handle(IPC.menuDo, (command) => {
    if (deps.run(command) === 'stay') return deps.view();
    deps.close();
    return null;
  });
  ipc.on(IPC.menuReady, (e, ...a) => {
    const height = a[0];
    if (mine(e) && typeof height === 'number' && height > 0 && height <= MAX_HEIGHT) deps.show(Math.ceil(height));
  });
  ipc.on(IPC.menuClose, (e) => {
    if (mine(e)) deps.close();
  });
}
