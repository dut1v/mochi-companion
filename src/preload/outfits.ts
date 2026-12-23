import { contextBridge, ipcRenderer } from 'electron';
import type { IPC } from '../shared/ipc';
import type { Outfit } from '../shared/outfits';
import type { OutfitsView } from '../shared/types';

export interface NekoOutfitsApi {
  get(): Promise<OutfitsView>;
  /** She puts it on. Resolves to what went wrong, or null. */
  wear(outfit: Outfit): Promise<string | null>;
}

// A sandboxed preload can only require('electron'): the channel names are repeated here, checked against IPC by type.
const CH = {
  outfitsGet: 'outfits:get',
  outfitsWear: 'outfits:wear'
} as const satisfies { [K in keyof typeof IPC as K extends `outfits${string}` ? K : never]: (typeof IPC)[K] };

const api: NekoOutfitsApi = {
  get: () => ipcRenderer.invoke(CH.outfitsGet),
  wear: (outfit) => ipcRenderer.invoke(CH.outfitsWear, outfit)
};

contextBridge.exposeInMainWorld('nekoOutfits', api);
