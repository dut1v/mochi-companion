import { contextBridge, ipcRenderer } from 'electron';
import type { IPC } from '../shared/ipc';
import type { Choice, SetupPageState } from '../shared/setup-types';

export interface MochiSetupApi {
  view(): Promise<SetupPageState>;
  check(): Promise<SetupPageState>;
  setChoice(c: Choice): Promise<SetupPageState>;
  start(): void;
  cancel(): void;
  restart(): void;
  openOllamaSite(): void;
  onChange(cb: (s: SetupPageState) => void): void;
}

// A sandboxed preload can only require('electron'): the channel names are repeated here, checked against IPC by type.
const CH = {
  setupView: 'setup:view',
  setupCheck: 'setup:check',
  setupChoice: 'setup:choice',
  setupStart: 'setup:start',
  setupCancel: 'setup:cancel',
  setupRestart: 'setup:restart',
  setupOllamaSite: 'setup:ollama-site',
  setupChanged: 'setup:changed'
} as const satisfies { [K in keyof typeof IPC as K extends `setup${string}` ? K : never]: (typeof IPC)[K] };

const api: MochiSetupApi = {
  view: () => ipcRenderer.invoke(CH.setupView),
  check: () => ipcRenderer.invoke(CH.setupCheck),
  setChoice: (c) => ipcRenderer.invoke(CH.setupChoice, c),
  start: () => ipcRenderer.send(CH.setupStart),
  cancel: () => ipcRenderer.send(CH.setupCancel),
  restart: () => ipcRenderer.send(CH.setupRestart),
  openOllamaSite: () => ipcRenderer.send(CH.setupOllamaSite),
  onChange: (cb) => {
    ipcRenderer.on(CH.setupChanged, (_e, s: SetupPageState) => cb(s));
  }
};

contextBridge.exposeInMainWorld('mochiSetup', api);
