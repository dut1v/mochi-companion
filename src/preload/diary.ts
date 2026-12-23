import { contextBridge, ipcRenderer } from 'electron';
import type { IPC } from '../shared/ipc';
import type { DiaryView } from '../shared/types';

export interface NekoDiaryApi {
  get(): Promise<DiaryView>;
  /** Asks the user first. Resolves to the diary without the page, or null: the page stays. */
  tear(day: string): Promise<DiaryView | null>;
  onChanged(cb: () => void): void;
}

// A sandboxed preload can only require('electron'): the channel names are repeated here, checked against IPC by type.
const CH = {
  diaryGet: 'diary:get',
  diaryTear: 'diary:tear',
  diaryChanged: 'diary:changed'
} as const satisfies { [K in keyof typeof IPC as K extends `diary${string}` ? K : never]: (typeof IPC)[K] };

const api: NekoDiaryApi = {
  get: () => ipcRenderer.invoke(CH.diaryGet),
  tear: (day) => ipcRenderer.invoke(CH.diaryTear, day),
  onChanged: (cb) => void ipcRenderer.on(CH.diaryChanged, () => cb())
};

contextBridge.exposeInMainWorld('nekoDiary', api);
