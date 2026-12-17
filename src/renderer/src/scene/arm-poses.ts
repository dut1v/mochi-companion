import { MathUtils } from 'three';
import type { ArmPose } from '../behavior/body-intent';

// Normalized rig: she faces +Z, +Y is up, her left arm points along +X in the T-pose and life.ts lowers
// it about z (left -70°, right +70°). All shapes and rates below are start values: the user tunes them on
// the live model so the arms do not pass through the body.

/** A pose in human terms, degrees. The right arm mirrors the left. */
export interface ArmShape {
  /** Upper arm lifted from the rest drop toward horizontal. */
  lift: number;
  /** Upper arm swung forward, toward the camera. */
  forward: number;
  /** Extra elbow bend, the forearm folding forward. */
  elbow: number;
  /** Hand bent forward at the wrist. */
  wrist: number;
  /** Shoulder raised (+) or dropped (−). */
  shoulder: number;
  /** Curl of each finger joint. */
  fingers: number;
}

export const ARM_SHAPES: Record<ArmPose, ArmShape> = {
  rest: { lift: 0, forward: 0, elbow: 0, wrist: 0, shoulder: 0, fingers: 12 },
  crossed: { lift: 30, forward: 40, elbow: 100, wrist: 10, shoulder: 3, fingers: 20 },
  clasped: { lift: 10, forward: 25, elbow: 55, wrist: 30, shoulder: 0, fingers: 30 },
  droop: { lift: -5, forward: 0, elbow: 0, wrist: 0, shoulder: -6, fingers: 8 },
  guard: { lift: 25, forward: 35, elbow: 95, wrist: 20, shoulder: 5, fingers: 35 }
};

/** Exponential rate (1/s) at which the arms move to a new pose: ~92% done in 0.5 s. */
export const ARM_BLEND_PER_S = 5;
/** The same toward guard: a quick pull to the chest. */
export const ARM_GUARD_BLEND_PER_S = 14;

/** Thumb joints curl this share of the other fingers' curl. */
export const THUMB_CURL_FACTOR = 0.5;

export interface Euler3 {
  x: number;
  y: number;
  z: number;
} // radians

/** Radians added to each arm bone's rotation. */
export interface ArmOffsets {
  shoulder: Euler3;
  upperArm: Euler3;
  lowerArm: Euler3;
  hand: Euler3;
}

const rad = MathUtils.degToRad;
// `0 - v` keeps a zero +0, where `-v` would give -0.
const mirror = (e: Euler3): Euler3 => ({ x: e.x, y: 0 - e.y, z: 0 - e.z });

/**
 * The shape as rotation offsets (Euler XYZ, radians). Left arm: +z lifts it, -y swings it forward;
 * -y folds the forearm and the hand forward. The right arm mirrors y and z.
 */
export function armOffsets(shape: ArmShape, side: 'left' | 'right'): ArmOffsets {
  const left: ArmOffsets = {
    shoulder: { x: 0, y: 0, z: rad(shape.shoulder) },
    upperArm: { x: 0, y: 0 - rad(shape.forward), z: rad(shape.lift) },
    lowerArm: { x: 0, y: 0 - rad(shape.elbow), z: 0 },
    hand: { x: 0, y: 0 - rad(shape.wrist), z: 0 }
  };
  if (side === 'left') return left;
  return {
    shoulder: mirror(left.shoulder),
    upperArm: mirror(left.upperArm),
    lowerArm: mirror(left.lowerArm),
    hand: mirror(left.hand)
  };
}

/** Rotation of one finger joint for a curl; thumb joints curl THUMB_CURL_FACTOR as much. */
export function fingerRotation(curlDeg: number, side: 'left' | 'right', thumb: boolean): Euler3 {
  // The palm faces down in the T-pose: -z curls the left fingers toward it, +z the right ones.
  const curl = rad(curlDeg) * (thumb ? THUMB_CURL_FACTOR : 1);
  return { x: 0, y: 0, z: side === 'left' ? 0 - curl : curl };
}

/** Each field moved from `current` toward `target` by k (0..1). */
export function blendShape(current: ArmShape, target: ArmShape, k: number): ArmShape {
  const at = (f: keyof ArmShape) => current[f] + (target[f] - current[f]) * k;
  return {
    lift: at('lift'),
    forward: at('forward'),
    elbow: at('elbow'),
    wrist: at('wrist'),
    shoulder: at('shoulder'),
    fingers: at('fingers')
  };
}
