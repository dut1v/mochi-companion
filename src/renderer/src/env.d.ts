/// <reference types="vite/client" />
import type { NekoApi } from '../../preload/index';
import type { NekoSettingsApi } from '../../preload/settings';
import type { MochiSetupApi } from '../../preload/setup';

declare global {
  interface Window {
    neko: NekoApi;
    nekoSettings: NekoSettingsApi;
    mochiSetup: MochiSetupApi;
  }
}
