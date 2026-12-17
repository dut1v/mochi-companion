import type { Emotion } from '../../../shared/types';
import type { ArmPose, EarPose, TailMode } from './body-intent';

export interface MoodInput {
  emotion: Emotion;
  listening: boolean;
  dozing: boolean;
  petting: boolean;
  /** A poke reaction is playing. */
  poked: boolean;
  /** That reaction is angry (2nd poke or more within a minute). */
  angry: boolean;
}

const EARS: Record<Emotion, EarPose> = {
  neutral: 'rest', happy: 'up', annoyed: 'back', embarrassed: 'side', sad: 'droop', surprised: 'up', sleepy: 'droop',
};
const TAIL: Record<Emotion, TailMode> = {
  neutral: 'sway', happy: 'wag', annoyed: 'lash', embarrassed: 'swish', sad: 'still', surprised: 'still', sleepy: 'limp',
};
const ARMS: Record<Emotion, ArmPose> = {
  neutral: 'rest', happy: 'rest', annoyed: 'crossed', embarrassed: 'clasped', sad: 'droop', surprised: 'rest', sleepy: 'rest',
};

export function earsFor(m: MoodInput): EarPose {
  if (m.poked) return 'back';
  if (m.petting) return 'soft';
  if (m.listening) return 'forward';
  if (m.dozing) return 'droop';
  return EARS[m.emotion];
}

export function tailFor(m: MoodInput): TailMode {
  if (m.poked) return 'lash';
  if (m.petting) return 'swish';
  if (m.dozing) return 'limp';
  return TAIL[m.emotion];
}

export function armsFor(m: MoodInput): ArmPose {
  if (m.poked) return m.angry ? 'crossed' : 'guard';
  if (m.petting) return 'clasped';
  if (m.dozing) return 'rest';
  return ARMS[m.emotion];
}
