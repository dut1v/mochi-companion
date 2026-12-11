export const MOUTH_FLOOR = 0.02;
export const MOUTH_FULL = 0.2;
export const MOUTH_MAX = 0.8;
const ATTACK_PER_SEC = 25;
const RELEASE_PER_SEC = 10;

/** RMS of the audio -> target opening of the `aa` expression. */
export function levelToMouth(rms: number): number {
  const t = (rms - MOUTH_FLOOR) / (MOUTH_FULL - MOUTH_FLOOR);
  return Math.min(1, Math.max(0, t)) * MOUTH_MAX;
}

/** Smooths the mouth: opens quickly, closes more slowly. */
export class MouthFollower {
  private value = 0;

  update(level: number, dt: number): number {
    const target = levelToMouth(level);
    const rate = target > this.value ? ATTACK_PER_SEC : RELEASE_PER_SEC;
    this.value += (target - this.value) * Math.min(1, rate * dt);
    return this.value;
  }
}
