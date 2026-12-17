import { Euler, Quaternion, Vector3 } from 'three';
import type { Camera, Object3D } from 'three';
import type { VRM } from '@pixiv/three-vrm';
import { ACTION_MS, type Body, type BodyAction, type BodyIntent, type EarPose, type TailMode } from '../behavior/body-intent';
import { findCatParts, type EarPart, type SpringJointLike } from './cat-parts';
import { headCircle } from './head-region';

// Axes: world space is model space here. She stands at the origin facing +Z (VRM0 models are turned by
// rotateVRM0), +Y is up and her left is +X. All angles, forces and rates below are start values:
// the user tunes them on the live model.

type Angles = { x: number; y: number; z: number };
type Force = readonly [x: number, y: number, z: number];

// ---- Ears with a base bone (outside the spring): radians added to the base's rest rotation.
// Model-space Euler XYZ for the LEFT ear; the right ear mirrors y and z.
// +x tilts the ear forward, -z tilts the left ear outward, +y turns its opening outward.
const EAR_POSE_RAD: Record<EarPose, Angles> = {
  rest: { x: 0, y: 0, z: 0 },
  up: { x: 0.1, y: 0, z: 0.2 }, // perked: straighter, a little forward (happy, surprised)
  forward: { x: 0.35, y: 0, z: 0.1 }, // tipped toward the user (listening)
  back: { x: -0.6, y: 0.3, z: -0.35 }, // pinned back and out (annoyed, poked)
  side: { x: -0.1, y: 0.2, z: -0.45 }, // lowered to the sides (embarrassed)
  droop: { x: -0.25, y: 0.1, z: -0.8 }, // hanging down to the sides (sad, sleepy, dozing)
  soft: { x: -0.3, y: 0.1, z: -0.2 } // softly pressed back (petting)
};
/** Exponential rate (1/s) at which an ear moves to a new pose. */
const EAR_RATE_PER_S = 8;
/** Peak of an ear twitch, LEFT ear, radians as in EAR_POSE_RAD: a quick flick back and out. */
const EAR_TWITCH_RAD: Angles = { x: -0.5, y: 0.35, z: -0.25 };

// ---- Ears without a base bone: world force added to their spring joints' own gravity (gravityPower
// units, against the ear spring's stiffness: 1.5 on the user's model). LEFT ear; the right ear mirrors x.
const EAR_FORCE: Record<EarPose, Force> = {
  rest: [0, 0, 0],
  up: [0, 0.4, 0], // slightly up
  forward: [0, 0.4, 0], // slightly up
  back: [0, 0, -1.2],
  side: [0.8, 0, 0], // outward
  droop: [0, -1.2, 0],
  soft: [0, 0, -0.6] // a little back
};
/** Peak force of an ear twitch on a baseless LEFT ear: back and out. */
const EAR_TWITCH_FORCE: Force = [0.6, 0, -1.2];

// ---- Tail: world force added to the tail joints' own gravity (gravityPower units, against the tail's
// stiffness: 0.8 on the user's model). A long chain bends a lot even under a small force: every joint
// adds its own bend.
export const SWAY_PERIOD_S = 3.2; // neutral: slow sway
export const WAG_PERIOD_S = 0.9; // happy: quicker wag
export const LASH_PERIOD_S = 0.45; // annoyed, poked: sharp lashing
const SWISH_PERIOD_S = 2.4; // embarrassed, petting: slow, wide swish
// Peak sideways force per mode.
const SWAY_POWER = 0.08;
const WAG_POWER = 0.25;
const LASH_POWER = 0.4;
const SWISH_POWER = 0.16;
/** Exponent < 1 squares the lash wave off, so the tail snaps from side to side. */
const LASH_SNAP = 0.4;
/** Downward force for 'limp': the tail hangs down. */
const LIMP_POWER = 0.5;
/** Exponential rate (1/s) of the change between tail modes: ~95% done in 0.5 s. */
const TAIL_BLEND_PER_S = 6;
/** Peak sideways force of a tail flick; flicks alternate sides. */
const TAIL_FLICK_POWER = 0.6;

/** Below this length an added gravity counts as none. */
const ZERO_FORCE = 1e-9;

const TAIL_MODES: readonly TailMode[] = ['sway', 'wag', 'lash', 'swish', 'still', 'limp'];

// `0 - v` mirrors 0 to +0, where `-v` would give -0.
const mirrorAngles = (a: Angles, side: EarPart['side']): Angles =>
  side === 'left' ? { ...a } : { x: a.x, y: 0 - a.y, z: 0 - a.z };
const mirrorForce = (f: Force, side: EarPart['side']): Force => (side === 'left' ? f : [0 - f[0], f[1], f[2]]);

/** Radians added to an ear base's rest rotation for a pose (model-space Euler angles, order XYZ). */
export function earOffset(pose: EarPose, side: 'left' | 'right'): { x: number; y: number; z: number } {
  return mirrorAngles(EAR_POSE_RAD[pose], side);
}

const sideways = (x: number) => ({ x, y: 0, z: 0, power: Math.abs(x) });

/**
 * Spring force added to the tail joints' own gravity: world direction and power.
 * (x, y, z) is the force itself (direction times power); power is its length.
 */
export function tailForce(mode: TailMode, tSec: number): { x: number; y: number; z: number; power: number } {
  const wave = (periodS: number) => Math.sin((2 * Math.PI * tSec) / periodS);
  switch (mode) {
    case 'sway':
      return sideways(SWAY_POWER * wave(SWAY_PERIOD_S));
    case 'wag':
      return sideways(WAG_POWER * wave(WAG_PERIOD_S));
    case 'lash': {
      const s = wave(LASH_PERIOD_S);
      return sideways(LASH_POWER * Math.sign(s) * Math.abs(s) ** LASH_SNAP);
    }
    case 'swish':
      return sideways(SWISH_POWER * wave(SWISH_PERIOD_S));
    case 'still':
      return { x: 0, y: 0, z: 0, power: 0 };
    case 'limp':
      return { x: 0, y: -LIMP_POWER, z: 0, power: LIMP_POWER };
  }
}

/** A one-shot over ACTION_MS[kind]: 0 -> 1 -> 0, quick out (peak at a quarter of the run), slower back. */
class Burst {
  private elapsedS = -1; // < 0: not playing

  constructor(private readonly durationS: number) {}

  start(): void {
    this.elapsedS = 0;
  }

  /** Advances by dt and returns the envelope. */
  step(dt: number): number {
    if (this.elapsedS < 0) return 0;
    this.elapsedS += dt;
    const p = this.elapsedS / this.durationS;
    if (p >= 1) {
      this.elapsedS = -1;
      return 0;
    }
    return Math.sin(Math.PI * Math.sqrt(p));
  }
}

/** A spring joint's own gravity, remembered at creation: every frame writes own + added, never accumulates. */
interface SpringGravity {
  settings: SpringJointLike['settings'];
  dir: Vector3;
  power: number;
}

const remember = (j: SpringJointLike): SpringGravity => ({
  settings: j.settings,
  dir: j.settings.gravityDir.clone(),
  power: j.settings.gravityPower
});

const gravity = new Vector3();
function setGravity(g: SpringGravity, added: Vector3): void {
  gravity.copy(g.dir).multiplyScalar(g.power).add(added);
  const length = gravity.length();
  if (length < ZERO_FORCE) {
    g.settings.gravityDir.copy(g.dir);
    g.settings.gravityPower = 0;
    return;
  }
  g.settings.gravityDir.copy(gravity).divideScalar(length);
  g.settings.gravityPower = length;
}

interface Part {
  start(action: BodyAction): void;
  update(intent: BodyIntent, dt: number, timeS: number): void;
}

const euler = new Euler();
const turn = new Quaternion();
const earForce = new Vector3();

function createEar(part: EarPart): Part {
  const { side, base } = part;
  const twitch = new Burst(ACTION_MS['ear-twitch'] / 1000);
  const twitchRad = mirrorAngles(EAR_TWITCH_RAD, side);
  const start = (action: BodyAction) => {
    if (action.kind === 'ear-twitch' && action.side === side) twitch.start();
  };

  if (base) {
    // Model-space turns are applied in the parent's frame: local = P^-1 * turn * P * rest,
    // with P the parent's world rotation in the rest pose (read once, here).
    const rest = base.quaternion.clone();
    const parentWorld = base.parent ? base.parent.getWorldQuaternion(new Quaternion()) : new Quaternion();
    const parentWorldInv = parentWorld.clone().invert();
    const offset: Angles = { x: 0, y: 0, z: 0 };
    return {
      start,
      update(intent, dt) {
        const target = earOffset(intent.ears, side);
        const k = 1 - Math.exp(-EAR_RATE_PER_S * dt);
        offset.x += (target.x - offset.x) * k;
        offset.y += (target.y - offset.y) * k;
        offset.z += (target.z - offset.z) * k;
        const b = twitch.step(dt);
        euler.set(offset.x + twitchRad.x * b, offset.y + twitchRad.y * b, offset.z + twitchRad.z * b, 'XYZ');
        turn.setFromEuler(euler);
        base.quaternion.copy(parentWorldInv).multiply(turn).multiply(parentWorld).multiply(rest);
      }
    };
  }

  const springs = part.joints.map(remember);
  const force = new Vector3();
  const twitchForce = mirrorForce(EAR_TWITCH_FORCE, side);
  return {
    start,
    update(intent, dt) {
      const [x, y, z] = mirrorForce(EAR_FORCE[intent.ears], side);
      force.lerp(earForce.set(x, y, z), 1 - Math.exp(-EAR_RATE_PER_S * dt));
      const b = twitch.step(dt);
      earForce.set(twitchForce[0], twitchForce[1], twitchForce[2]).multiplyScalar(b).add(force);
      for (const s of springs) setGravity(s, earForce);
    }
  };
}

function createTail(joints: SpringJointLike[]): Part {
  const springs = joints.map(remember);
  // Each mode's share of the force; the current mode's goes to 1, the others to 0.
  const weights = Object.fromEntries(TAIL_MODES.map((m) => [m, 0])) as Record<TailMode, number>;
  const flick = new Burst(ACTION_MS['tail-flick'] / 1000);
  let flickSide = 1;
  const force = new Vector3();
  return {
    start(action) {
      if (action.kind !== 'tail-flick') return;
      flickSide = -flickSide;
      flick.start();
    },
    update(intent, dt, timeS) {
      const k = 1 - Math.exp(-TAIL_BLEND_PER_S * dt);
      force.set(0, 0, 0);
      for (const mode of TAIL_MODES) {
        weights[mode] += ((mode === intent.tail ? 1 : 0) - weights[mode]) * k;
        const f = tailForce(mode, timeS);
        force.x += f.x * weights[mode];
        force.y += f.y * weights[mode];
        force.z += f.z * weights[mode];
      }
      force.x += flickSide * TAIL_FLICK_POWER * flick.step(dt);
      for (const s of springs) setGravity(s, force);
    }
  };
}

/**
 * The VRM body: ears and tail show the intent; the head's place on screen is reported for touches.
 * Create it before the first frame: rest rotations and spring settings are read once, here.
 */
export function createVrmBody(vrm: VRM, camera: Camera, viewport: () => { width: number; height: number }): Body {
  const cat = findCatParts(vrm.springBoneManager?.joints ?? []);
  const parts: Part[] = [];
  if (cat.leftEar) parts.push(createEar(cat.leftEar));
  if (cat.rightEar) parts.push(createEar(cat.rightEar));
  if (cat.tail.length > 0) parts.push(createTail(cat.tail));
  const head: Object3D | null = vrm.humanoid.getNormalizedBoneNode('head');
  const headWorld = new Vector3();
  let timeS = 0;

  return {
    headRegion() {
      if (!head) return null;
      camera.updateMatrixWorld();
      head.getWorldPosition(headWorld);
      const { width, height } = viewport();
      return headCircle(headWorld, camera, width, height);
    },
    apply(intent, dtSec) {
      timeS += dtSec;
      // Ears and tail only so far: torso actions (shift, glance, stretch, flinch) and intent.arms are ignored.
      for (const action of intent.actions) for (const p of parts) p.start(action);
      for (const p of parts) p.update(intent, dtSec, timeS);
    }
  };
}
