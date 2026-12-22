import type { Emotion, Point } from '../../../shared/types';
import type { BodyIntent, ScreenCircle } from '../behavior/body-intent';

/** Everything her body needs to know to show one frame. */
export interface AvatarFrame {
  intent: BodyIntent;
  /** The face to show: intent.face, else the reply's emotion. */
  emotion: Emotion;
  /** Mouth opening, 0..MOUTH_MAX. */
  mouth: number;
  cursorNdc: Point | null;
  dozing: boolean;
  /** Her bubble is on screen. */
  talking: boolean;
  /** "…" is on screen: she has no words yet. */
  thinking: boolean;
  /** True for one frame when she greets the user. */
  greet: boolean;
}

export interface Avatar {
  /** For the log. */
  readonly name: string;
  /** Where the head is on screen (client px), or null if unknown. */
  headRegion(): ScreenCircle | null;
  /** Client px: the bubble's bottom centre goes just above this point. */
  bubbleAnchor(): Point | null;
  /** Poses and draws her for this frame. Call once per frame. */
  update(frame: AvatarFrame, dtSec: number): void;
}

export interface LoadedAvatar {
  avatar: Avatar;
  /** Opacity 0..255 under a client point. */
  readAlpha(clientX: number, clientY: number): number;
  onFrame(cb: (dtSec: number) => void): void;
}
