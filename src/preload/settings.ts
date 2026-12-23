import { contextBridge, ipcRenderer } from 'electron';
import type { IPC } from '../shared/ipc';
import type { Faces, MemoryCounts, MemoryKind, PickedProgram, SaveResult, SettingsPatch, SettingsView } from '../shared/types';

export interface NekoSettingsApi {
  get(): Promise<SettingsView>;
  save(p: SettingsPatch): Promise<SaveResult>;
  openCharacter(): void;
  clearMemory(kind: MemoryKind): Promise<MemoryCounts | null>;
  /** false: she is hidden and cannot take a new key. */
  changeHotkey(): Promise<boolean>;
  restart(): void;
  runningApps(): Promise<string[]>;
  pickProgram(): Promise<PickedProgram | null>;
  faces(): Promise<Faces>;
  openSetup(): void;
}

// A sandboxed preload can only require('electron'): a runtime import of shared/ipc would be a shared chunk it cannot load.
// Type-only import instead; 'satisfies' makes the compiler catch any drift from IPC.
const CH = {
  settingsGet: 'settings:get',
  settingsSave: 'settings:save',
  settingsOpenCharacter: 'settings:open-character',
  settingsClearMemory: 'settings:clear-memory',
  settingsChangeHotkey: 'settings:change-hotkey',
  settingsRestart: 'settings:restart',
  settingsRunningApps: 'settings:running-apps',
  settingsPickProgram: 'settings:pick-program',
  settingsFaces: 'settings:faces',
  settingsOpenSetup: 'settings:open-setup'
} as const satisfies { [K in keyof typeof IPC as K extends `settings${string}` ? K : never]: (typeof IPC)[K] };

const api: NekoSettingsApi = {
  get: () => ipcRenderer.invoke(CH.settingsGet),
  save: (p) => ipcRenderer.invoke(CH.settingsSave, p),
  openCharacter: () => ipcRenderer.send(CH.settingsOpenCharacter),
  clearMemory: (kind) => ipcRenderer.invoke(CH.settingsClearMemory, kind),
  changeHotkey: () => ipcRenderer.invoke(CH.settingsChangeHotkey),
  restart: () => ipcRenderer.send(CH.settingsRestart),
  runningApps: () => ipcRenderer.invoke(CH.settingsRunningApps),
  pickProgram: () => ipcRenderer.invoke(CH.settingsPickProgram),
  faces: () => ipcRenderer.invoke(CH.settingsFaces),
  openSetup: () => ipcRenderer.send(CH.settingsOpenSetup)
};

contextBridge.exposeInMainWorld('nekoSettings', api);
