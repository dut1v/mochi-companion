import type { BodyAction } from './body-intent';

export const IDLE_MIN_MS = 20_000, IDLE_MAX_MS = 60_000;
export const DOZE_IDLE_MIN_MS = 60_000, DOZE_IDLE_MAX_MS = 180_000;
export const STRETCH_MIN_MS = 600_000, STRETCH_MAX_MS = 1_200_000;
export const SMALL_ACTIONS = ['ear-twitch', 'tail-flick', 'shift', 'glance'] as const;

export interface IdleContext {
  dozing: boolean;
  /** Talking, listening or busy (typing to her, bubble up): no stretch. */
  engaged: boolean;
  /** A touch reaction is playing: nothing new starts. */
  reacting: boolean;
}

/** Decides when Mochi does a small idle move or a stretch. Pure, time and randomness injected. */
export class IdleScheduler {
  private smallLeft: number;
  private stretchLeft: number;

  constructor(private readonly random: () => number = Math.random) {
    this.smallLeft = this.between(IDLE_MIN_MS, IDLE_MAX_MS);
    this.stretchLeft = this.between(STRETCH_MIN_MS, STRETCH_MAX_MS);
  }

  update(dtMs: number, c: IdleContext): BodyAction | null {
    this.smallLeft -= dtMs;
    this.stretchLeft -= dtMs;
    if (c.reacting) {
      if (this.smallLeft <= 0) this.resetSmall(c.dozing);
      return null;
    }
    const stretch = this.stretchLeft <= 0 && !c.dozing && !c.engaged;
    if (stretch) this.stretchLeft = this.between(STRETCH_MIN_MS, STRETCH_MAX_MS);
    if (this.smallLeft <= 0) {
      if (stretch) {
        this.resetSmall(c.dozing);
        return { kind: 'stretch' };
      }
      return this.fireSmall(c.dozing);
    }
    return stretch ? { kind: 'stretch' } : null;
  }

  private fireSmall(dozing: boolean): BodyAction {
    const kind = dozing ? 'ear-twitch' : SMALL_ACTIONS[Math.floor(this.random() * SMALL_ACTIONS.length)];
    let action: BodyAction;
    switch (kind) {
      case 'ear-twitch':
        action = { kind, side: this.random() < 0.5 ? 'left' : 'right' };
        break;
      case 'glance':
        action = { kind, dir: this.random() < 0.5 ? -1 : 1 };
        break;
      case 'tail-flick':
        action = { kind };
        break;
      default:
        action = { kind: 'shift' };
    }
    this.resetSmall(dozing);
    return action;
  }

  private resetSmall(dozing: boolean): void {
    this.smallLeft = dozing
      ? this.between(DOZE_IDLE_MIN_MS, DOZE_IDLE_MAX_MS)
      : this.between(IDLE_MIN_MS, IDLE_MAX_MS);
  }

  private between(min: number, max: number): number {
    return min + this.random() * (max - min);
  }
}
