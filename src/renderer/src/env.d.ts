/// <reference types="vite/client" />
import type { NekoApi } from '../../preload/index';
import type { NekoSettingsApi } from '../../preload/settings';

declare global {
  interface Window {
    neko: NekoApi;
    nekoSettings: NekoSettingsApi;
  }
}
