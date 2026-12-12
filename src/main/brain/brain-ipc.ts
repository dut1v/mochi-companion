import { ipcMain, type BrowserWindow } from 'electron';
import { IPC } from '../../shared/ipc';
import type { ReplyEvent } from '../../shared/types';
import type { TurnRunner } from './turns';

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

/**
 * Forwards chat messages and recorded audio from the renderer to the TurnRunner and streams every
 * event back (tagged with its requestId by the runner). The renderer's ReplyGate decides which
 * turn's events to show (see reply-gate.ts).
 */
export function registerBrainIpc(win: BrowserWindow, createRunner: (emit: (e: ReplyEvent) => void) => TurnRunner): TurnRunner {
  const emit = (e: ReplyEvent): void => {
    if (win.isDestroyed() || win.webContents.isDestroyed()) return;
    win.webContents.send(IPC.brainEvent, e);
  };
  const runner = createRunner(emit);
  // Handlers return the new turn's id immediately (0 = nothing started); the turn continues in the background.
  ipcMain.handle(IPC.brainSend, (_e, text: unknown): number =>
    typeof text === 'string' ? runner.start({ text }) : 0
  );
  ipcMain.handle(IPC.voiceSend, (_e, audio: unknown): number =>
    audio instanceof Uint8Array && audio.length >= 1 && audio.length <= MAX_AUDIO_BYTES ? runner.start({ audio }) : 0
  );
  ipcMain.on(IPC.interrupt, () => runner.interrupt());
  return runner;
}
