import type { Notice } from '../../../shared/types';

export const MAX_QUEUED_NOTICES = 3;

/** Notices that arrive while a reply is on screen wait here (newest three) instead of mixing into the reply text. */
export class NoticeQueue {
  private queue: Notice[] = [];

  /** Returns the notice to show right now, or null if it was queued behind an active reply. */
  post(n: Notice, replyActive: boolean): Notice | null {
    if (!replyActive) return n;
    this.queue.push(n);
    if (this.queue.length > MAX_QUEUED_NOTICES) this.queue.shift();
    return null;
  }

  next(): Notice | null {
    return this.queue.shift() ?? null;
  }

  clear(): void {
    this.queue = [];
  }
}
