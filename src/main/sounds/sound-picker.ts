import type { Emotion } from '../../shared/types';
import type { SoundClip, SoundFolder, SoundLibrary } from './sound-library';

export const SOUND_CHANCE: Record<Emotion, number> = {
  annoyed: 0.5,
  surprised: 0.5,
  embarrassed: 0.5,
  happy: 0.3,
  sad: 0.3,
  sleepy: 0.3,
  neutral: 0.05,
};

const NYA = /\bnya+(?:n|h+)?\b/i;

export function hasNya(text: string): boolean {
  return NYA.test(text);
}

export class SoundPicker {
  private readonly last = new Map<SoundFolder, SoundClip>();

  constructor(
    private readonly library: SoundLibrary,
    private readonly random: () => number = Math.random,
  ) {}

  /** Rolls the emotion's chance, then picks a clip. */
  forEmotion(e: Emotion): SoundClip | null {
    if (!(this.random() < SOUND_CHANCE[e])) return null;
    return this.pick(e);
  }

  /** No roll: a clip whenever the folder has one. */
  nya(): SoundClip | null {
    return this.pick('nya');
  }

  private pick(folder: SoundFolder): SoundClip | null {
    const clips = this.library.get(folder) ?? [];
    if (clips.length === 0) return null;
    const previous = this.last.get(folder);
    const candidates = clips.length >= 2 ? clips.filter((c) => c !== previous) : clips;
    const clip = candidates[Math.floor(this.random() * candidates.length)];
    this.last.set(folder, clip);
    return clip;
  }
}
