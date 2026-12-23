import { IPC } from '../../shared/ipc';
import type { Faces, MemoryCounts, MemoryKind, PickedProgram, SaveResult, SettingsView } from '../../shared/types';

export interface SettingsIpcDeps {
  view(): SettingsView;
  save(input: unknown): SaveResult;
  openCharacter(): void;
  /** false: the user declined. */
  clearMemory(kind: MemoryKind): Promise<boolean>;
  /** false: she cannot take a new key now. */
  changeHotkey(): boolean;
  restart(): void;
  runningApps(): string[];
  /** null: the user picked nothing. */
  pickProgram(): Promise<PickedProgram | null>;
  faces(): Faces;
  openSetup(): void;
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
  handle(IPC.settingsClearMemory, async (kind): Promise<MemoryCounts | null> => {
    if (kind !== 'conversation' && kind !== 'facts' && kind !== 'diary') throw new Error('bad kind');
    return (await deps.clearMemory(kind)) ? deps.view().memory : null;
  });
  handle(IPC.settingsRunningApps, () => deps.runningApps());
  handle(IPC.settingsPickProgram, () => deps.pickProgram());
  handle(IPC.settingsFaces, () => deps.faces());
  on(IPC.settingsOpenSetup, () => deps.openSetup());
  on(IPC.settingsOpenCharacter, () => deps.openCharacter());
  handle(IPC.settingsChangeHotkey, () => deps.changeHotkey());
  on(IPC.settingsRestart, () => deps.restart());
}
