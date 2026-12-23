import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/ipc';
import type { BodyFilesResult, ListenTrouble, Notice, Point, Rect, ReplyEvent, TouchReport, VoiceConfig } from '../shared/types';

export interface NekoApi {
  getBody(): Promise<BodyFilesResult>;
  setInteractive(on: boolean): void;
  dragDown(screen: Point): void;
  dragMove(screen: Point): void;
  dragUp(screen: Point): void;
  showContextMenu(): void;
  onCursor(cb: (cursor: Point, win: Rect) => void): () => void;
  focusWindow(): void;
  reportIdle(): void;
  /** She was petted or poked (sent only while she is not busy); main decides whether she answers in words. */
  touch(t: TouchReport): void;
  sendMessage(text: string): Promise<number>;
  sendVoice(audio: Uint8Array): Promise<number>;
  listenTrouble(what: ListenTrouble): void;
  interrupt(): void;
  onVoiceMuted(cb: (muted: boolean) => void): () => void;
  onBrainEvent(cb: (e: ReplyEvent) => void): () => void;
  onNotice(cb: (n: Notice) => void): () => void;
  onDoze(cb: (on: boolean) => void): () => void;
  onQuietInterrupt(cb: () => void): () => void;
  rendererReady(): void;
  getVoiceConfig(): Promise<VoiceConfig>;
  onVoiceHotkey(cb: () => void): () => void;
}

function subscribe<A extends unknown[]>(channel: string, cb: (...args: A) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, ...args: unknown[]) => cb(...(args as A));
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: NekoApi = {
  getBody: () => ipcRenderer.invoke(IPC.getBody),
  setInteractive: (on) => ipcRenderer.send(IPC.setInteractive, on),
  dragDown: (p) => ipcRenderer.send(IPC.dragDown, p),
  dragMove: (p) => ipcRenderer.send(IPC.dragMove, p),
  dragUp: (p) => ipcRenderer.send(IPC.dragUp, p),
  showContextMenu: () => ipcRenderer.send(IPC.contextMenu),
  onCursor: (cb) => subscribe<[Point, Rect]>(IPC.cursor, cb),
  focusWindow: () => ipcRenderer.send(IPC.focusWindow),
  reportIdle: () => ipcRenderer.send(IPC.overlayIdle),
  touch: (t) => ipcRenderer.send(IPC.touch, t),
  sendMessage: (text) => ipcRenderer.invoke(IPC.brainSend, text),
  sendVoice: (audio) => ipcRenderer.invoke(IPC.voiceSend, audio),
  listenTrouble: (what) => ipcRenderer.send(IPC.listenTrouble, what),
  interrupt: () => ipcRenderer.send(IPC.interrupt),
  onVoiceMuted: (cb) => subscribe<[boolean]>(IPC.voiceMuted, cb),
  onBrainEvent: (cb) => subscribe<[ReplyEvent]>(IPC.brainEvent, cb),
  onNotice: (cb) => subscribe<[Notice]>(IPC.notice, cb),
  onDoze: (cb) => subscribe<[boolean]>(IPC.doze, cb),
  onQuietInterrupt: (cb) => subscribe<[]>(IPC.quietInterrupt, cb),
  rendererReady: () => ipcRenderer.send(IPC.rendererReady),
  getVoiceConfig: () => ipcRenderer.invoke(IPC.voiceConfig),
  onVoiceHotkey: (cb) => subscribe<[]>(IPC.voiceHotkey, cb)
};

contextBridge.exposeInMainWorld('neko', api);
