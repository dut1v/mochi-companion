import { IPC } from '../../shared/ipc';
import type { Choice, SetupPageState } from '../../shared/setup-types';
import type { IpcLike } from '../settings/settings-ipc';

/** The only address the setup window can open: for a refused or failed Ollama install. */
export const OLLAMA_SITE_URL = 'https://ollama.com/download';

export interface SetupIpcActions {
  view(): SetupPageState;
  check(): Promise<SetupPageState>;
  setChoice(c: Choice): SetupPageState;
  start(): void;
  cancel(): void;
  restart(): void;
  /** Opens OLLAMA_SITE_URL; takes nothing from the window. */
  openOllamaSite(): void;
}

function isChoice(v: unknown): v is Choice {
  if (typeof v !== 'object' || v === null) return false;
  const c = v as Record<string, unknown>;
  return (c['chatModel'] === 'big' || c['chatModel'] === 'small') && typeof c['voice'] === 'boolean';
}

/** Registered once. Every handler answers only the open setup window (`current()` is its webContents or null). */
export function registerSetupIpc(ipc: IpcLike, current: () => unknown | null, actions: SetupIpcActions): void {
  const allowed = (e: { sender: unknown }): boolean => {
    const s = current();
    return s !== null && s !== undefined && e.sender === s;
  };
  const handle = (ch: string, fn: (...a: unknown[]) => unknown): void =>
    ipc.handle(ch, (e, ...a) => (allowed(e) ? Promise.resolve().then(() => fn(...a)) : Promise.reject(new Error('not allowed'))));
  const on = (ch: string, fn: () => void): void =>
    ipc.on(ch, (e) => {
      if (allowed(e)) fn();
    });

  handle(IPC.setupView, () => actions.view());
  handle(IPC.setupCheck, () => actions.check());
  handle(IPC.setupChoice, (c) => {
    if (!isChoice(c)) throw new Error('bad choice');
    return actions.setChoice({ chatModel: c.chatModel, voice: c.voice });
  });
  on(IPC.setupStart, () => actions.start());
  on(IPC.setupCancel, () => actions.cancel());
  on(IPC.setupRestart, () => actions.restart());
  on(IPC.setupOllamaSite, () => actions.openOllamaSite());
}
