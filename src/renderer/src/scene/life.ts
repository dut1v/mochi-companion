import { MathUtils, Object3D, Vector3 } from 'three';
import type { Camera } from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { Point } from '../../../shared/types';
import { Attention } from './attention';
import { DOZE_HEAD_DEG } from './doze';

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

  const attention = new Attention();
  const lookTarget = new Object3D();
  const lookPoint = new Vector3();
  if (vrm.lookAt) {
    vrm.lookAt.autoUpdate = true;
    vrm.lookAt.target = lookTarget;
  }
  lookTarget.position.set(0, 1.3, 3.6); // in front of the face until cursor data arrives

  let dozing = false;
  let time = 0;

  return {
    setDozing(on) {
      dozing = on;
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

      const look = attention.update(dt, {
        cursorNdc,
        minClosed: eyes?.minClosed ?? 0,
        forceOpen: eyes?.forceOpen ?? false,
        dozing
      });
      vrm.expressionManager?.setValue('blink', look.closed);
      if (cursorNdc) {
        camera.updateMatrixWorld();
        lookPoint.set(cursorNdc.x, cursorNdc.y, 0.5).unproject(camera);
        lookTarget.position.copy(lookPoint);
      }
      // The head follows the cursor within limits; dozing drops it (+x rotation tilts it down).
      if (head) {
        head.rotation.y = look.x * MathUtils.degToRad(MAX_HEAD_YAW_DEG);
        head.rotation.x =
          -look.y * MathUtils.degToRad(MAX_HEAD_PITCH_DEG) + look.drop * MathUtils.degToRad(DOZE_HEAD_DEG);
      }
    }
  };
}
