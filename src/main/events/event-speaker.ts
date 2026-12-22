import type { EventTurnInput } from '../brain/turns';
import { eventNote } from './event-notes';
import type { LinePicker } from './event-lines';
import type { PcEvent } from './types';

export interface EventSpeakerDeps {
  runner: { startEvent(i: EventTurnInput): number };
  modelLoaded(): Promise<boolean>;
  /** Checked right before a turn starts, after the (possibly slow) model check; false drops the line. */
  canStart?(): boolean;
  picker: LinePicker;
  log(line: string): void;
}

/** Events she says hello to: the user is here for the first time today, or came back. */
const GREETINGS: ReadonlySet<PcEvent['kind']> = new Set(['first-today', 'back']);

/** Decides how Mochi voices a PC event: the model if it is loaded, else a canned line. */
export class EventSpeaker {
  constructor(private readonly deps: EventSpeakerDeps) {}

  /** true if a turn was started. */
  async speak(e: PcEvent): Promise<boolean> {
    const turn: EventTurnInput = { note: eventNote(e), ...(GREETINGS.has(e.kind) ? { greet: true } : {}) };
    let loaded = false;
    try {
      loaded = await this.deps.modelLoaded();
    } catch {
      loaded = false;
    }
    if (this.deps.canStart && !this.deps.canStart()) {
      this.deps.log('[events] line dropped: quiet');
      return false;
    }
    if (loaded) return this.deps.runner.startEvent(turn) !== 0;
    const line = this.deps.picker.pick(e);
    if (!line) {
      this.deps.log(`[events] no canned line for ${e.kind}`);
      return false;
    }
    return this.deps.runner.startEvent({ ...turn, line }) !== 0;
  }
}
