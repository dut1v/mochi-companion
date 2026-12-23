import type { Chattiness } from '../../shared/types';
import type { EventKind, PcEvent } from '../events/types';

/** Minimum gap between any two spoken event lines, by chattiness. */
export const GLOBAL_GAP_MS: Record<Chattiness, number> = {
  quiet: 1_800_000,
  normal: 600_000,
  chatty: 180_000
};

/** Minimum gap between two lines of the same kind. */
export const KIND_COOLDOWN_MS: Record<EventKind, number> = {
  'app-focus': 1_200_000,
  'app-start': 900_000,
  'app-exit': 900_000,
  back: 1_800_000,
  'first-today': 0,
  'late-night': 21_600_000,
  'long-session': 3_600_000,
  'high-load': 1_800_000,
  'download-done': 300_000,
  'quiet-end': 600_000,
  // touches and a peek into her diary never reach the director: they have their own pace
  pet: 0,
  poke: 0,
  'diary-open': 0
};

/** Same kind about the same program. */
export const SAME_APP_COOLDOWN_MS = 3_600_000;
export const CONVERSATION_GRACE_MS = 60_000;
export const SNOOZE_MS = 3_600_000;
export const QUIET_CHATTINESS_KINDS: readonly EventKind[] = [
  'first-today',
  'back',
  'late-night',
  'long-session',
  'download-done',
  'quiet-end'
];
export const GAP_EXEMPT: readonly EventKind[] = ['first-today'];

export interface DirectorState {
  enabled: boolean;
  chattiness: Chattiness;
  quiet: boolean;
  snoozedUntil: number;
  doNotDisturb: boolean;
  busy: boolean;
  lastUserAt: number;
}

export type Verdict =
  | 'speak'
  | 'disabled'
  | 'quiet'
  | 'snoozed'
  | 'dnd'
  | 'busy'
  | 'conversation'
  | 'chattiness'
  | 'cooldown'
  | 'gap';

/** Rule-based (no AI) decision: may Mochi comment on this event right now? */
export class Director {
  private lastByKind = new Map<EventKind, number>();
  private lastByKindApp = new Map<string, number>();
  private lastSpokenAt = -Infinity;

  consider(e: PcEvent, now: number, s: DirectorState): Verdict {
    if (!s.enabled) return 'disabled';
    if (s.quiet) return 'quiet';
    if (s.snoozedUntil > now) return 'snoozed';
    if (s.doNotDisturb) return 'dnd';
    if (s.busy) return 'busy';
    if (now - s.lastUserAt < CONVERSATION_GRACE_MS) return 'conversation';
    if (s.chattiness === 'quiet' && !QUIET_CHATTINESS_KINDS.includes(e.kind)) return 'chattiness';

    const kindAt = this.lastByKind.get(e.kind);
    if (kindAt !== undefined && now - kindAt < KIND_COOLDOWN_MS[e.kind]) return 'cooldown';
    const appKey = 'app' in e ? `${e.kind}|${e.app.toLowerCase()}` : null;
    if (appKey !== null) {
      const appAt = this.lastByKindApp.get(appKey);
      if (appAt !== undefined && now - appAt < SAME_APP_COOLDOWN_MS) return 'cooldown';
    }

    if (!GAP_EXEMPT.includes(e.kind) && now - this.lastSpokenAt < GLOBAL_GAP_MS[s.chattiness]) {
      return 'gap';
    }

    this.lastByKind.set(e.kind, now);
    if (appKey !== null) this.lastByKindApp.set(appKey, now);
    this.lastSpokenAt = now;
    return 'speak';
  }
}
