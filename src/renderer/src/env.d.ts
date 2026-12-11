/// <reference types="vite/client" />
import type { NekoApi } from '../../preload/index';

declare global {
  interface Window {
    neko: NekoApi;
  }
}
