import { ipcMain, type BrowserWindow } from 'electron';
import { IPC } from '../../shared/ipc';
import type { ReplyEvent } from '../../shared/types';
import type { Conversation } from './conversation';
import { errorMessage } from './ollama';

/**
 * Forwards chat messages from the renderer to the conversation and streams every event back,
 * tagged with an increasing requestId. Conversation.send aborts the previous turn itself;
 * the renderer's ReplyGate decides which turn's events to show (see reply-gate.ts).
 */
export function registerBrainIpc(win: BrowserWindow, conversation: Conversation): void {
  let requestId = 0;
  // Returns the new turn's id immediately (0 = nothing started); the stream continues in the background.
  ipcMain.handle(IPC.brainSend, (_e, text: unknown): number => {
    if (typeof text !== 'string' || text.trim() === '') return 0;
    const id = ++requestId;
    void (async () => {
      try {
        for await (const event of conversation.send(text)) {
          if (win.isDestroyed() || win.webContents.isDestroyed()) return;
          const reply: ReplyEvent = { ...event, requestId: id };
          win.webContents.send(IPC.brainEvent, reply);
        }
      } catch (err) {
        console.error('[brain] conversation failed:', err);
        // Never leave the turn silent: the renderer needs a terminal event for this requestId.
        if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
          const reply: ReplyEvent = { type: 'error', message: errorMessage(err), requestId: id };
          win.webContents.send(IPC.brainEvent, reply);
        }
      }
    })();
    return id;
  });
}
