import type { ReplyEvent } from '../../../shared/types';

/**
 * Lets only events of the current turn through. The turn id is assigned by main and reaches the
 * renderer a moment after submit, so events seen while it is unknown are buffered (only those newer
 * than anything known at submit) and replayed, in order, once the id arrives.
 */
export class ReplyGate {
  private currentId: number | null = null;
  private pendingTicket: number | null = null;
  private lastTicket = 0;
  private knownMax = 0; // highest turn id seen so far (events or resolved ids)
  private baseAtSubmit = 0;
  private buffer: ReplyEvent[] = [];

  /** Call at submit, before sending. Returns a ticket to pass to `resolve`. */
  beginSubmit(): number {
    this.pendingTicket = ++this.lastTicket;
    this.baseAtSubmit = this.knownMax;
    this.currentId = null;
    this.buffer = [];
    return this.pendingTicket;
  }

  /** Turn id returned by main for the submit. Returns buffered events of that turn to deliver now. */
  resolve(ticket: number, id: number): ReplyEvent[] {
    if (ticket !== this.pendingTicket) return []; // a newer submit superseded this one
    this.pendingTicket = null;
    this.currentId = id;
    this.knownMax = Math.max(this.knownMax, id);
    const ready = this.buffer.filter((e) => e.requestId === id);
    this.buffer = [];
    return ready;
  }

  /** A turn started by main (event line). Taken only when no submit is in flight; returns whether it was taken. */
  beginMain(id: number): boolean {
    this.knownMax = Math.max(this.knownMax, id);
    if (this.pendingTicket !== null) return false;
    this.currentId = id;
    this.buffer = [];
    return true;
  }

  /** Drops the current turn: nothing is delivered (even a late `resolve`) until the next `beginSubmit`. */
  cancel(): void {
    this.pendingTicket = null;
    this.currentId = null;
    this.buffer = [];
  }

  /** Returns the events to deliver now (zero or one). */
  accept(e: ReplyEvent): ReplyEvent[] {
    this.knownMax = Math.max(this.knownMax, e.requestId);
    if (this.pendingTicket !== null) {
      if (e.requestId > this.baseAtSubmit) this.buffer.push(e);
      return [];
    }
    return e.requestId === this.currentId ? [e] : [];
  }
}
