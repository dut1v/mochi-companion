import { IPC } from '../../shared/ipc';
import type { MemoryCounts, SaveResult, SettingsView } from '../../shared/types';

export interface SettingsIpcDeps {
  view(): SettingsView;
  save(input: unknown): SaveResult;
  pickVrm(): Promise<string | null>;
  openCharacter(): void;
  /** false: the user declined. */
  clearMemory(kind: 'conversation' | 'facts'): Promise<boolean>;
  changeHotkey(): void;
  restart(): void;
  runningApps(): string[];
}

export interface IpcLike {
  handle(ch: string, fn: (e: { sender: unknown }, ...a: unknown[]) => unknown): void;
  on(ch: string, fn: (e: { sender: unknown }, ...a: unknown[]) => void): void;
}

/** Registered once. Every handler answers only the currently open settings window (`sender()` is its webContents or null). */
export function registerSettingsIpc(ipc: IpcLike, sender: () => unknown | null, deps: SettingsIpcDeps): void {
  const allowed = (e: { sender: unknown }): boolean => {
    const s = sender();
    return s !== null && s !== undefined && e.sender === s;
  };
  const handle = (ch: string, fn: (...a: unknown[]) => unknown): void =>
    ipc.handle(ch, (e, ...a) => (allowed(e) ? Promise.resolve().then(() => fn(...a)) : Promise.reject(new Error('not allowed'))));
  const on = (ch: string, fn: () => void): void =>
    ipc.on(ch, (e) => {
      if (allowed(e)) fn();
    });

  handle(IPC.settingsGet, () => deps.view());
  handle(IPC.settingsSave, (input) => deps.save(input));
  handle(IPC.settingsPickVrm, () => deps.pickVrm());
  handle(IPC.settingsClearMemory, async (kind): Promise<MemoryCounts | null> => {
    if (kind !== 'conversation' && kind !== 'facts') throw new Error('bad kind');
    return (await deps.clearMemory(kind)) ? deps.view().memory : null;
  });
  handle(IPC.settingsRunningApps, () => deps.runningApps());
  on(IPC.settingsOpenCharacter, () => deps.openCharacter());
  on(IPC.settingsChangeHotkey, () => deps.changeHotkey());
  on(IPC.settingsRestart, () => deps.restart());
}
