/// <reference types="vite/client" />
import type { NekoApi } from '../../preload/index';
import type { NekoOutfitsApi } from '../../preload/outfits';
import type { NekoSettingsApi } from '../../preload/settings';
import type { MochiSetupApi } from '../../preload/setup';

declare global {
  interface Window {
    neko: NekoApi;
    nekoSettings: NekoSettingsApi;
    nekoOutfits: NekoOutfitsApi;
    mochiSetup: MochiSetupApi;
  }
}
