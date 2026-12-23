import { contextBridge, ipcRenderer } from 'electron';
import type { IPC } from '../shared/ipc';
import type { MenuCommand, MenuView } from '../shared/types';

export interface MochiMenuApi {
  get(): Promise<MenuView>;
  /** The menu after it, or null when it closes. */
  run(command: MenuCommand): Promise<MenuView | null>;
  /** Everything is drawn and this high: the window can show itself. */
  ready(height: number): void;
  close(): void;
}

// A sandboxed preload can only require('electron'): the channel names are repeated here, checked against IPC by type.
const CH = {
  menuGet: 'menu:get',
  menuDo: 'menu:do',
  menuReady: 'menu:ready',
  menuClose: 'menu:close'
} as const satisfies { [K in keyof typeof IPC as K extends `menu${string}` ? K : never]: (typeof IPC)[K] };

const api: MochiMenuApi = {
  get: () => ipcRenderer.invoke(CH.menuGet),
  run: (command) => ipcRenderer.invoke(CH.menuDo, command),
  ready: (height) => ipcRenderer.send(CH.menuReady, height),
  close: () => ipcRenderer.send(CH.menuClose)
};

contextBridge.exposeInMainWorld('mochiMenu', api);
