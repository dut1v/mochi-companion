import { ipcMain, type BrowserWindow } from 'electron';
import { IPC } from '../../shared/ipc';
import type { ReplyEvent } from '../../shared/types';
import type { Conversation } from './conversation';

/**
 * Forwards chat messages from the renderer to the conversation and streams every event back,
 * tagged with an increasing requestId. Conversation.send aborts the previous turn itself;
 * the renderer drops events whose requestId is lower than the highest one it has seen.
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
      }
    })();
    return id;
  });
}
