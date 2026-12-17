import { MathUtils, Object3D, Vector3 } from 'three';
import type { Camera } from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { Point } from '../../../shared/types';
import { BlinkScheduler } from './blink';
import { DOZE_HEAD_DEG, Doze } from './doze';
import { eyelidWeight } from './eyelids';

// Relaxed rest pose (normalized rig: model faces +Z, left arm points along +X in the T-pose).
// Rotating leftUpperArm about Z by a negative angle lowers it; rightUpperArm needs the opposite sign.
const ARM_DROP_DEG = 70; // from horizontal
const ELBOW_BEND_DEG = 12;

const BREATH_AMPLITUDE_RAD = 0.02;
const BREATH_PERIOD_S = 4;
/** On an inhale the upper arms spread this far from the rest drop; on the exhale they come back. */
export const ARM_BREATH_RAD = 0.012;

const MAX_HEAD_YAW_DEG = 20;
const MAX_HEAD_PITCH_DEG = 10;
const HEAD_SMOOTHING_PER_S = 6; // exponential rate; frame-rate independent
/** How fast the eyelid floor (petting, stretching) eases toward its target, per second (~0.1 s to mostly there). */
export const EYELID_FLOOR_RATE = 11;

/** The eyes the behavior asks for this frame (from BodyIntent). */
export interface EyeIntent {
  /** Eyelids at least this closed, 0..1. */
  minClosed: number;
  /** Eyes open over dozing; the dozing head tilt goes too. */
  forceOpen: boolean;
}

export interface Life {
  setDozing(on: boolean): void;
  /** Without `eyes` the eyelids only blink and doze. */
  update(dt: number, cursorNdc: Point | null, eyes?: EyeIntent): void;
}

export function createLife(vrm: VRM, camera: Camera): Life {
  const humanoid = vrm.humanoid;
  const bone = (name: Parameters<typeof humanoid.getNormalizedBoneNode>[0]) =>
    humanoid.getNormalizedBoneNode(name);
  const leftUpperArm = bone('leftUpperArm');
  const rightUpperArm = bone('rightUpperArm');
  const leftLowerArm = bone('leftLowerArm');
  const rightLowerArm = bone('rightLowerArm');
  const spine = bone('spine');
  const head = bone('head');

  const blink = new BlinkScheduler();
  const lookTarget = new Object3D();
  const lookPoint = new Vector3();
  if (vrm.lookAt) {
    vrm.lookAt.autoUpdate = true;
    vrm.lookAt.target = lookTarget;
  }
  lookTarget.position.set(0, 1.3, 3.6); // in front of the face until cursor data arrives

  const doze = new Doze();
  let time = 0;
  let yaw = 0;
  let pitch = 0;
  let eyelidFloor = 0;

  return {
    setDozing(on) {
      doze.set(on);
    },
    update(dt, cursorNdc, eyes) {
      time += dt;

      // Rest pose, then breathing on top: the spine, and the arms spreading a little on the inhale.
      const breath = Math.sin((2 * Math.PI * time) / BREATH_PERIOD_S);
      const drop = MathUtils.degToRad(ARM_DROP_DEG);
      const bend = MathUtils.degToRad(ELBOW_BEND_DEG);
      const sway = ARM_BREATH_RAD * breath;
      if (leftUpperArm) leftUpperArm.rotation.z = -drop + sway;
      if (rightUpperArm) rightUpperArm.rotation.z = drop - sway;
      if (leftLowerArm) leftLowerArm.rotation.z = -bend;
      if (rightLowerArm) rightLowerArm.rotation.z = bend;
      if (spine) spine.rotation.x = BREATH_AMPLITUDE_RAD * breath;

      // Forced open (poked while dozing) wakes the doze; if she is still dozing afterwards the eyes and
      // head drift back down over the doze close time, no jump.
      let dozeWeight: number;
      if (eyes?.forceOpen) {
        doze.wake();
        dozeWeight = 0;
      } else {
        dozeWeight = doze.update(dt);
      }
      eyelidFloor += ((eyes?.minClosed ?? 0) - eyelidFloor) * (1 - Math.exp(-EYELID_FLOOR_RATE * dt));
      vrm.expressionManager?.setValue('blink', eyelidWeight(blink.update(dt * 1000), dozeWeight, eyelidFloor));
      const headDoze = dozeWeight;

      // Head follows the cursor, smoothed, within limits; neutral when there is no data.
      let targetYaw = 0;
      let targetPitch = 0;
      if (cursorNdc) {
        const nx = MathUtils.clamp(cursorNdc.x, -1, 1);
        const ny = MathUtils.clamp(cursorNdc.y, -1, 1);
        targetYaw = nx * MathUtils.degToRad(MAX_HEAD_YAW_DEG);
        targetPitch = -ny * MathUtils.degToRad(MAX_HEAD_PITCH_DEG); // +x rotation tilts the head down
        camera.updateMatrixWorld();
        lookPoint.set(cursorNdc.x, cursorNdc.y, 0.5).unproject(camera);
        lookTarget.position.copy(lookPoint);
      }
      // Dozing: the cursor matters less and the head drops (+x rotation tilts it down).
      targetYaw *= 1 - headDoze;
      targetPitch = targetPitch * (1 - headDoze) + MathUtils.degToRad(DOZE_HEAD_DEG) * headDoze;
      const k = 1 - Math.exp(-HEAD_SMOOTHING_PER_S * dt);
      yaw += (targetYaw - yaw) * k;
      pitch += (targetPitch - pitch) * k;
      if (head) {
        head.rotation.y = yaw;
        head.rotation.x = pitch;
      }
    }
  };
}
