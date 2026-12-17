import type { Emotion } from '../../../shared/types';

export type EarPose = 'rest' | 'up' | 'forward' | 'back' | 'side' | 'droop' | 'soft';
export type TailMode = 'sway' | 'wag' | 'lash' | 'swish' | 'still' | 'limp';
export type ArmPose = 'rest' | 'crossed' | 'clasped' | 'droop' | 'guard';

export type BodyAction =
  | { kind: 'ear-twitch'; side: 'left' | 'right' }
  | { kind: 'tail-flick' }
  | { kind: 'shift' }
  | { kind: 'glance'; dir: -1 | 1 }
  | { kind: 'stretch' }
  | { kind: 'flinch'; strength: number };

export const ACTION_MS: Record<BodyAction['kind'], number> = {
  'ear-twitch': 400,
  'tail-flick': 600,
  shift: 1500,
  glance: 1800,
  stretch: 3000,
  flinch: 300,
};

export interface BodyIntent {
  ears: EarPose;
  tail: TailMode;
  arms: ArmPose;
  /** One-shots that start this frame; the body plays each for ACTION_MS[kind]. */
  actions: BodyAction[];
  /** Face shown instead of the reply's emotion; null = the chat decides. */
  face: Emotion | null;
  /** Minimum eyelid closure 0..1 (petting 0.5, stretch 0.8). */
  eyelids: number;
  /** Eyes forced open over dozing (poked while dozing). */
  eyesOpen: boolean;
}

export interface ScreenCircle {
  x: number;
  y: number;
  r: number;
} // client px

export interface Body {
  /** Where the head is on screen (client px), or null if unknown. */
  headRegion(): ScreenCircle | null;
  /** Plays the intent. Call after life.update and before vrm.update. */
  apply(intent: BodyIntent, dtSec: number): void;
}
