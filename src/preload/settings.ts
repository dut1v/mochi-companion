import { contextBridge, ipcRenderer } from 'electron';
import type { IPC } from '../shared/ipc';
import type { MemoryCounts, SaveResult, SettingsPatch, SettingsView } from '../shared/types';

export interface NekoSettingsApi {
  get(): Promise<SettingsView>;
  save(p: SettingsPatch): Promise<SaveResult>;
  pickVrm(): Promise<string | null>;
  openCharacter(): void;
  clearMemory(kind: 'conversation' | 'facts'): Promise<MemoryCounts | null>;
  changeHotkey(): void;
  restart(): void;
  runningApps(): Promise<string[]>;
}

// A sandboxed preload can only require('electron'): a runtime import of shared/ipc would be a shared chunk it cannot load.
// Type-only import instead; 'satisfies' makes the compiler catch any drift from IPC.
const CH = {
  settingsGet: 'settings:get',
  settingsSave: 'settings:save',
  settingsPickVrm: 'settings:pick-vrm',
  settingsOpenCharacter: 'settings:open-character',
  settingsClearMemory: 'settings:clear-memory',
  settingsChangeHotkey: 'settings:change-hotkey',
  settingsRestart: 'settings:restart',
  settingsRunningApps: 'settings:running-apps'
} as const satisfies { [K in keyof typeof IPC as K extends `settings${string}` ? K : never]: (typeof IPC)[K] };

const api: NekoSettingsApi = {
  get: () => ipcRenderer.invoke(CH.settingsGet),
  save: (p) => ipcRenderer.invoke(CH.settingsSave, p),
  pickVrm: () => ipcRenderer.invoke(CH.settingsPickVrm),
  openCharacter: () => ipcRenderer.send(CH.settingsOpenCharacter),
  clearMemory: (kind) => ipcRenderer.invoke(CH.settingsClearMemory, kind),
  changeHotkey: () => ipcRenderer.send(CH.settingsChangeHotkey),
  restart: () => ipcRenderer.send(CH.settingsRestart),
  runningApps: () => ipcRenderer.invoke(CH.settingsRunningApps)
};

contextBridge.exposeInMainWorld('nekoSettings', api);
