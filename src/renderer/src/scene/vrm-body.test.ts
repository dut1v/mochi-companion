import { describe, expect, it } from 'vitest';
import { Euler, MathUtils, Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { VRM } from '@pixiv/three-vrm';
import { ACTION_MS, type ArmPose, type Body, type BodyAction, type BodyIntent } from '../behavior/body-intent';
import { ARM_BLEND_PER_S, ARM_GUARD_BLEND_PER_S, ARM_SHAPES } from './arm-poses';
import type { SpringJointLike } from './cat-parts';
import { headCircle } from './head-region';
import { LASH_PERIOD_S, SWAY_PERIOD_S, WAG_PERIOD_S, actionEnvelope, createVrmBody, earOffset, tailForce } from './vrm-body';

const FRAME_S = 1 / 60;
const KINDS = ['ear-twitch', 'tail-flick', 'shift', 'glance', 'stretch', 'flinch'] as const;

function intent(over: Partial<BodyIntent> = {}): BodyIntent {
  return { ears: 'rest', tail: 'still', arms: 'rest', actions: [], face: null, eyelids: 0, eyesOpen: false, ...over };
}
/** Plays `it` for `seconds`; its actions start on the first frame only. */
function play(body: Body, it: BodyIntent, seconds: number): void {
  const frames = Math.round(seconds / FRAME_S);
  for (let i = 0; i < frames; i++) body.apply(i === 0 ? it : { ...it, actions: [] }, FRAME_S);
}
function bone(name: string, parent?: Object3D): Object3D {
  const o = new Object3D();
  o.name = name;
  parent?.add(o);
  return o;
}
const joint = (b: Object3D, power = 0): SpringJointLike => ({
  bone: b,
  settings: { gravityDir: new Vector3(0, -1, 0), gravityPower: power }
});
function fakeVrm(joints: SpringJointLike[], head: Object3D | null = null): VRM {
  return {
    humanoid: { getNormalizedBoneNode: (name: string) => (name === 'head' ? head : null) },
    springBoneManager: { joints: new Set(joints) }
  } as unknown as VRM;
}
function stageCamera(): PerspectiveCamera {
  const camera = new PerspectiveCamera(30, 400 / 600, 0.1, 20);
  camera.position.set(0, 0.95, 4.3);
  camera.lookAt(0, 0.95, 0);
  camera.updateMatrixWorld();
  return camera;
}
const viewport = () => ({ width: 400, height: 600 });

/** Head (turned away from identity) > ear base (with its own rest tilt) > two spring joints, both sides. */
function earedModel() {
  const root = bone('Root');
  const head = bone('J_Bip_C_Head', root);
  head.position.set(0, 1.4, 0);
  head.rotation.set(0.3, 0.8, -0.2);
  const side = (s: 'L' | 'R', sign: number) => {
    const base = bone(`J_Opt_${s}_CatEar1_01`, head);
    base.position.set(0.08 * sign, 0.16, 0);
    base.rotation.set(0.25, -0.1 * sign, -0.6 * sign);
    const j1 = bone(`J_Opt_${s}_CatEar2_01`, base);
    const j2 = bone(`J_Opt_${s}_CatEar2_end_01`, j1);
    j2.position.set(0, 0.08, 0);
    return { base, joints: [joint(j1), joint(j2)] };
  };
  const left = side('L', 1);
  const right = side('R', -1);
  root.updateMatrixWorld(true);
  return { left, right, vrm: fakeVrm([...left.joints, ...right.joints]) };
}

/** What life.ts writes every frame into the components it owns; the body adds to these. */
const LIFE = { upperArm: 1.2, lowerArm: 0.2, spine: 0.01, headPitch: 0.05, headYaw: 0.1 };
const ARM_BONES = ['leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm'] as const;
/** Bones only the body turns in an arm pose; every other finger bone is missing, as on a model without them. */
const POSE_BONES = [
  'leftShoulder',
  'rightShoulder',
  'leftHand',
  'rightHand',
  'leftIndexProximal',
  'rightIndexProximal',
  'leftThumbProximal',
  'rightThumbProximal'
] as const;
const TORSO_BONES = ['hips', 'spine', 'head', ...ARM_BONES, ...POSE_BONES] as const;

/** Humanoid bones, no springs; `live` runs each frame as the app does: life.ts first, then the body. */
function torsoModel() {
  const b = Object.fromEntries(TORSO_BONES.map((n) => [n, bone(n)])) as Record<(typeof TORSO_BONES)[number], Object3D>;
  b.hips.rotation.set(0.05, -0.1, 0.02); // a rest pose that is not identity
  b.leftShoulder.rotation.set(0.03, -0.02, 0.05); // so are these
  b.rightHand.rotation.set(-0.04, 0.06, 0.01);
  const nodes: Record<string, Object3D> = b;
  const vrm = {
    humanoid: { getNormalizedBoneNode: (name: string) => nodes[name] ?? null },
    springBoneManager: { joints: new Set() }
  } as unknown as VRM;
  const life = () => {
    b.leftUpperArm.rotation.z = -LIFE.upperArm;
    b.rightUpperArm.rotation.z = LIFE.upperArm;
    b.leftLowerArm.rotation.z = -LIFE.lowerArm;
    b.rightLowerArm.rotation.z = LIFE.lowerArm;
    b.spine.rotation.x = LIFE.spine;
    b.head.rotation.x = LIFE.headPitch;
    b.head.rotation.y = LIFE.headYaw;
  };
  life();
  const body = createVrmBody(vrm, stageCamera(), viewport);
  const live: Body = {
    headRegion: () => body.headRegion(),
    apply(it, dt) {
      life();
      body.apply(it, dt);
    }
  };
  return { b, live };
}

describe('actionEnvelope', () => {
  it('action envelopes start and end at zero and peak at one', () => {
    for (const kind of KINDS) {
      expect(actionEnvelope(kind, 0)).toBe(0);
      expect(actionEnvelope(kind, ACTION_MS[kind])).toBe(0);
      expect(actionEnvelope(kind, ACTION_MS[kind] + 1000)).toBe(0);
      const peak = Math.max(...Array.from({ length: 101 }, (_, i) => actionEnvelope(kind, (ACTION_MS[kind] * i) / 100)));
      expect(peak).toBeCloseTo(1, 1);
    }
    expect(actionEnvelope('stretch', 1500)).toBe(1);
    expect(actionEnvelope('flinch', 90)).toBeCloseTo(1, 1);
  });

  it('stays within 0..1 and starts gently: nothing snaps on the first frame', () => {
    for (const kind of KINDS) {
      for (let i = -10; i <= 130; i++) {
        const v = actionEnvelope(kind, (ACTION_MS[kind] * i) / 100);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(actionEnvelope(kind, 1000 / 60)).toBeLessThan(0.2);
    }
  });

  it('shift, glance and stretch hold in the middle half; twitches, flicks and flinches peak at 30%, then fall', () => {
    for (const kind of ['shift', 'glance', 'stretch'] as const) {
      for (const p of [0.25, 0.4, 0.6, 0.75]) expect(actionEnvelope(kind, ACTION_MS[kind] * p)).toBe(1);
      expect(actionEnvelope(kind, ACTION_MS[kind] * 0.1)).toBeLessThan(1);
      expect(actionEnvelope(kind, ACTION_MS[kind] * 0.9)).toBeLessThan(1);
    }
    for (const kind of ['ear-twitch', 'tail-flick', 'flinch'] as const) {
      const at = (p: number) => actionEnvelope(kind, ACTION_MS[kind] * p);
      expect(at(0.3)).toBeCloseTo(1, 6);
      expect(at(0.15)).toBeLessThan(at(0.25));
      expect(at(0.5)).toBeLessThan(at(0.4));
      expect(at(0.8)).toBeLessThan(at(0.5));
    }
  });
});

describe('earOffset', () => {
  it('rest adds nothing; back and forward tilt the ear opposite ways; sides mirror', () => {
    expect(earOffset('rest', 'left')).toEqual({ x: 0, y: 0, z: 0 });
    expect(earOffset('rest', 'right')).toEqual({ x: 0, y: 0, z: 0 });
    expect(earOffset('back', 'left').x).not.toBe(0);
    expect(Math.sign(earOffset('back', 'left').x)).toBe(-Math.sign(earOffset('forward', 'left').x));
    expect(earOffset('side', 'left').z).not.toBe(0);
    expect(earOffset('side', 'left').z).toBe(-earOffset('side', 'right').z);
  });
});

describe('tailForce', () => {
  it('the tail wags side to side; still and limp do not', () => {
    const early = tailForce('wag', 0.25 * WAG_PERIOD_S).x;
    const late = tailForce('wag', 0.75 * WAG_PERIOD_S).x;
    expect(early).not.toBe(0);
    expect(Math.sign(early)).toBe(-Math.sign(late));

    expect(LASH_PERIOD_S).toBeLessThan(WAG_PERIOD_S);
    expect(WAG_PERIOD_S).toBeLessThan(SWAY_PERIOD_S);
    const maxSide = (mode: 'sway' | 'wag', period: number): number => {
      let max = 0;
      for (let i = 0; i <= 100; i++) max = Math.max(max, Math.abs(tailForce(mode, (i / 100) * period).x));
      return max;
    };
    expect(maxSide('sway', SWAY_PERIOD_S)).toBeLessThan(maxSide('wag', WAG_PERIOD_S));

    for (const t of [0, 0.3, 1.7]) {
      expect(tailForce('still', t).x).toBe(0);
      expect(tailForce('limp', t).x).toBe(0);
    }
    expect(tailForce('limp', 0).y).toBeLessThan(0);
  });

  it('power is the length of the force', () => {
    for (const mode of ['sway', 'wag', 'lash', 'swish', 'still', 'limp'] as const) {
      for (const t of [0, 0.2, 0.9, 2.3]) {
        const f = tailForce(mode, t);
        expect(f.power).toBeCloseTo(Math.hypot(f.x, f.y, f.z), 12);
      }
    }
  });
});

describe('createVrmBody', () => {
  it('a model without ears, tail or head bone plays any intent without errors', () => {
    const everything: BodyAction[] = [
      { kind: 'ear-twitch', side: 'left' },
      { kind: 'ear-twitch', side: 'right' },
      { kind: 'tail-flick' },
      { kind: 'shift' },
      { kind: 'glance', dir: 1 },
      { kind: 'stretch' },
      { kind: 'flinch', strength: 1 }
    ];
    const bare = fakeVrm([]);
    const noSprings = { humanoid: { getNormalizedBoneNode: () => null } } as unknown as VRM;
    for (const vrm of [bare, noSprings]) {
      const body = createVrmBody(vrm, stageCamera(), viewport);
      expect(() => {
        body.apply(intent({ ears: 'back', tail: 'lash', arms: 'crossed', actions: everything }), 0.016);
        body.apply(intent({ ears: 'droop', tail: 'limp' }), 0.016);
      }).not.toThrow();
      expect(body.headRegion()).toBeNull();
    }
  });

  it('turns ear bases about model-space axes from their rest pose, without accumulating', () => {
    const { left, right, vrm } = earedModel();
    const ears = [
      { side: 'left' as const, base: left.base },
      { side: 'right' as const, base: right.base }
    ].map((e) => ({ ...e, restLocal: e.base.quaternion.clone(), restWorld: e.base.getWorldQuaternion(new Quaternion()) }));
    const body = createVrmBody(vrm, stageCamera(), viewport);

    play(body, intent({ ears: 'back' }), 5);
    for (const e of ears) {
      // The model-space offset turns the ear's rest orientation in the world, whatever its parents' rotation.
      const o = earOffset('back', e.side);
      const expected = new Quaternion().setFromEuler(new Euler(o.x, o.y, o.z, 'XYZ')).multiply(e.restWorld);
      expect(e.base.getWorldQuaternion(new Quaternion()).angleTo(expected)).toBeLessThan(1e-5);
      expect(e.base.quaternion.angleTo(e.restLocal)).toBeGreaterThan(0.05);
    }

    play(body, intent({ ears: 'rest' }), 5);
    for (const e of ears) expect(e.base.quaternion.angleTo(e.restLocal)).toBeLessThan(1e-5);
  });

  it('an ear twitch is a short burst on one ear', () => {
    const { left, right, vrm } = earedModel();
    const leftRest = left.base.quaternion.clone();
    const rightRest = right.base.quaternion.clone();
    const body = createVrmBody(vrm, stageCamera(), viewport);

    play(body, intent({ actions: [{ kind: 'ear-twitch', side: 'left' }] }), ACTION_MS['ear-twitch'] / 2000);
    expect(left.base.quaternion.angleTo(leftRest)).toBeGreaterThan(0.05);
    expect(right.base.quaternion.angleTo(rightRest)).toBeLessThan(1e-5);

    play(body, intent(), ACTION_MS['ear-twitch'] / 1000);
    expect(left.base.quaternion.angleTo(leftRest)).toBeLessThan(1e-5);
  });

  it('ears without a base bone are moved by spring force', () => {
    const head = bone('Head');
    const l1 = bone('Ear_L_1', head);
    const r1 = bone('Ear_R_1', head);
    const leftJoints = [joint(l1), joint(bone('Ear_L_2', l1))];
    const rightJoints = [joint(r1), joint(bone('Ear_R_2', r1))];
    const body = createVrmBody(fakeVrm([...leftJoints, ...rightJoints]), stageCamera(), viewport);
    const all = [...leftJoints, ...rightJoints];

    play(body, intent({ ears: 'droop' }), 2);
    for (const j of all) {
      expect(j.settings.gravityPower).toBeGreaterThan(0);
      expect(j.settings.gravityDir.y).toBeLessThan(0);
      expect(j.settings.gravityDir.length()).toBeCloseTo(1, 9);
    }

    play(body, intent({ ears: 'back' }), 2);
    for (const j of all) expect(j.settings.gravityDir.z).toBeLessThan(0);

    play(body, intent({ ears: 'side' }), 2); // outward: her left is +X
    for (const j of leftJoints) expect(j.settings.gravityDir.x).toBeGreaterThan(0);
    for (const j of rightJoints) expect(j.settings.gravityDir.x).toBeLessThan(0);

    play(body, intent({ ears: 'rest' }), 5);
    for (const j of all) {
      expect(j.settings.gravityPower).toBeLessThan(1e-6);
      expect(j.settings.gravityDir.toArray()).toEqual([0, -1, 0]);
    }
  });

  it("the tail force adds to the joints' own gravity and goes back to it", () => {
    const hips = bone('J_Bip_C_Hips');
    const t1 = bone('J_Opt_C_CatTail1_01', hips);
    const t2 = bone('J_Opt_C_CatTail2_01', t1);
    const heavy = joint(t1, 0.3); // a tail that already has some gravity of its own
    const light = joint(t2);
    const body = createVrmBody(fakeVrm([light, heavy]), stageCamera(), viewport);

    play(body, intent({ tail: 'limp' }), 3);
    expect(heavy.settings.gravityPower).toBeGreaterThan(0.3);
    for (const j of [heavy, light]) {
      expect(j.settings.gravityDir.y).toBeLessThan(0);
      expect(j.settings.gravityDir.length()).toBeCloseTo(1, 9);
    }

    play(body, intent({ tail: 'wag' }), 2);
    let min = 0;
    let max = 0;
    for (let i = 0; i < Math.ceil(WAG_PERIOD_S / FRAME_S); i++) {
      body.apply(intent({ tail: 'wag' }), FRAME_S);
      min = Math.min(min, light.settings.gravityDir.x);
      max = Math.max(max, light.settings.gravityDir.x);
    }
    expect(min).toBeLessThan(0);
    expect(max).toBeGreaterThan(0);

    play(body, intent({ tail: 'still' }), 5);
    expect(heavy.settings.gravityPower).toBeCloseTo(0.3, 6);
    expect(heavy.settings.gravityDir.y).toBeCloseTo(-1, 6);
    expect(light.settings.gravityPower).toBeLessThan(1e-6);
    expect(light.settings.gravityDir.toArray()).toEqual([0, -1, 0]);
  });

  it('a tail flick pushes the tail sideways for a moment', () => {
    const hips = bone('J_Bip_C_Hips');
    const tail = joint(bone('J_Opt_C_CatTail1_01', hips));
    const body = createVrmBody(fakeVrm([tail]), stageCamera(), viewport);

    play(body, intent({ tail: 'still', actions: [{ kind: 'tail-flick' }] }), ACTION_MS['tail-flick'] / 2000);
    expect(tail.settings.gravityPower).toBeGreaterThan(0);
    expect(Math.abs(tail.settings.gravityDir.x)).toBeGreaterThan(0.9);

    play(body, intent({ tail: 'still' }), ACTION_MS['tail-flick'] / 1000);
    expect(tail.settings.gravityPower).toBeLessThan(1e-6);
  });

  it('a shift tilts the hips sideways from their rest pose, holds without piling up, and alternates sides', () => {
    const { b, live } = torsoModel();
    const rest = b.hips.rotation.clone();

    play(live, intent({ actions: [{ kind: 'shift' }] }), 0.5); // the hold: 25%..75% of 1.5 s
    const first = b.hips.rotation.z - rest.z;
    expect(Math.abs(first)).toBeGreaterThan(0.02);
    play(live, intent(), 0.5); // still holding: rest + offset, never offset added onto last frame's
    expect(b.hips.rotation.z - rest.z).toBeCloseTo(first, 12);
    expect(b.hips.rotation.x).toBe(rest.x);
    expect(b.hips.rotation.y).toBe(rest.y);

    play(live, intent(), 1);
    expect(b.hips.rotation.z).toBe(rest.z);

    play(live, intent({ actions: [{ kind: 'shift' }] }), 0.5);
    expect(Math.sign(b.hips.rotation.z - rest.z)).toBe(-Math.sign(first));
  });

  it("a glance turns the head toward dir on top of life's yaw, and back", () => {
    const { b, live } = torsoModel();

    play(live, intent({ actions: [{ kind: 'glance', dir: 1 }] }), 0.9); // the middle of 1.8 s
    const turn = b.head.rotation.y - LIFE.headYaw;
    expect(turn).toBeGreaterThan(0.1);
    expect(b.head.rotation.x).toBe(LIFE.headPitch);

    play(live, intent(), 1);
    expect(b.head.rotation.y).toBe(LIFE.headYaw);

    play(live, intent({ actions: [{ kind: 'glance', dir: -1 }] }), 0.9);
    expect(b.head.rotation.y - LIFE.headYaw).toBeCloseTo(-turn, 12);
  });

  it('a stretch raises both arms, straightens the elbows and arches the back, touching only z of the arms', () => {
    const { b, live } = torsoModel();

    play(live, intent({ actions: [{ kind: 'stretch' }] }), 1.5);
    expect(b.leftUpperArm.rotation.z).toBeGreaterThan(0); // above the horizontal of the T-pose
    expect(b.rightUpperArm.rotation.z).toBeCloseTo(-b.leftUpperArm.rotation.z, 12);
    expect(b.leftLowerArm.rotation.z).toBeCloseTo(0, 12);
    expect(b.rightLowerArm.rotation.z).toBeCloseTo(0, 12);
    expect(b.spine.rotation.x).toBeLessThan(LIFE.spine - 0.05); // -x: back
    for (const n of ARM_BONES) {
      expect(b[n].rotation.x).toBe(0);
      expect(b[n].rotation.y).toBe(0);
    }

    play(live, intent(), 1.6);
    expect(b.leftUpperArm.rotation.z).toBe(-LIFE.upperArm);
    expect(b.rightUpperArm.rotation.z).toBe(LIFE.upperArm);
    expect(b.leftLowerArm.rotation.z).toBe(-LIFE.lowerArm);
    expect(b.rightLowerArm.rotation.z).toBe(LIFE.lowerArm);
    expect(b.spine.rotation.x).toBe(LIFE.spine);
  });

  it('a flinch jerks the spine and head back by its strength', () => {
    const peakBack = (strength: number) => {
      const { b, live } = torsoModel();
      let spine = 0;
      let head = 0;
      for (let i = 0; i < Math.ceil(ACTION_MS.flinch / 1000 / FRAME_S); i++) {
        live.apply(intent(i === 0 ? { actions: [{ kind: 'flinch', strength }] } : {}), FRAME_S);
        spine = Math.min(spine, b.spine.rotation.x - LIFE.spine);
        head = Math.min(head, b.head.rotation.x - LIFE.headPitch);
      }
      play(live, intent(), 0.1);
      expect(b.spine.rotation.x).toBe(LIFE.spine);
      expect(b.head.rotation.x).toBe(LIFE.headPitch);
      expect(b.head.rotation.y).toBe(LIFE.headYaw);
      return { spine, head };
    };
    const full = peakBack(1);
    const half = peakBack(0.5);
    expect(full.spine).toBeLessThan(-0.05);
    expect(full.head).toBeLessThan(-0.05);
    expect(half.spine).toBeCloseTo(full.spine / 2, 12);
    expect(half.head).toBeCloseTo(full.head / 2, 12);
  });

  it('different actions play at once; a repeat of the same kind starts it over', () => {
    const { b, live } = torsoModel();
    play(live, intent({ actions: [{ kind: 'stretch' }] }), 1.2);
    const stretched = b.spine.rotation.x;
    play(live, intent({ actions: [{ kind: 'flinch', strength: 1 }, { kind: 'glance', dir: 1 }] }), 0.1);
    expect(b.spine.rotation.x).toBeLessThan(stretched - 0.05); // the flinch adds to the stretch
    expect(b.head.rotation.y).toBeGreaterThan(LIFE.headYaw + 0.01); // and the glance starts
    expect(b.leftLowerArm.rotation.z).toBeCloseTo(0, 12); // the stretch still holds

    const glance = intent({ actions: [{ kind: 'glance', dir: 1 }] });
    const again = torsoModel();
    play(again.live, glance, 1.5);
    play(again.live, glance, 1); // at 2.5 s the first glance alone would be over; the second one holds
    expect(again.b.head.rotation.y - LIFE.headYaw).toBeGreaterThan(0.1);
  });

  it('apply does not accumulate: the same intent gives the same pose frame after frame', () => {
    const { b, live } = torsoModel();
    const crossed = intent({ arms: 'crossed' });
    const pose = () => Object.values(b).flatMap((o) => [o.rotation.x, o.rotation.y, o.rotation.z]);
    for (let i = 0; i < 100; i++) live.apply(crossed, 0.1);
    expect(b.leftLowerArm.rotation.y).toBeLessThan(-1); // the pose is on
    const settled = pose();
    for (let i = 0; i < 100; i++) live.apply(crossed, 0.1);
    pose().forEach((v, i) => expect(Math.abs(v - settled[i])).toBeLessThanOrEqual(1e-6));
  });

  it('arms ease into a pose and back to rest', () => {
    const { b, live } = torsoModel();
    const shoulderRest = b.leftShoulder.rotation.clone();
    const handRest = b.rightHand.rotation.clone();

    for (let i = 0; i < 100; i++) live.apply(intent({ arms: 'crossed' }), 0.1);
    expect(b.leftLowerArm.rotation.y).toBeCloseTo(-MathUtils.degToRad(ARM_SHAPES.crossed.elbow), 3);

    for (let i = 0; i < 100; i++) live.apply(intent({ arms: 'rest' }), 0.1);
    expect(b.leftLowerArm.rotation.y).toBeCloseTo(0, 3);
    expect(b.leftIndexProximal.rotation.z).toBeCloseTo(-MathUtils.degToRad(ARM_SHAPES.rest.fingers), 3);
    // The bones the body owns go back to their own rest pose, not to zero.
    for (const [o, rest] of [
      [b.leftShoulder, shoulderRest],
      [b.rightHand, handRest]
    ] as const) {
      expect(o.rotation.x).toBeCloseTo(rest.x, 6);
      expect(o.rotation.y).toBeCloseTo(rest.y, 6);
      expect(o.rotation.z).toBeCloseTo(rest.z, 6);
    }
  });

  it('arms come to guard quicker than to the other poses', () => {
    const firstStep = (pose: ArmPose) => {
      const { b, live } = torsoModel();
      live.apply(intent({ arms: pose }), 0.1);
      return b.leftLowerArm.rotation.y / -MathUtils.degToRad(ARM_SHAPES[pose].elbow); // share of the way
    };
    expect(firstStep('guard')).toBeCloseTo(1 - Math.exp(-ARM_GUARD_BLEND_PER_S * 0.1), 9);
    expect(firstStep('crossed')).toBeCloseTo(1 - Math.exp(-ARM_BLEND_PER_S * 0.1), 9);
  });

  it('a stretch takes the arms over and gives them back', () => {
    const { b, live } = torsoModel();
    const crossed = intent({ arms: 'crossed' });
    const elbow = -MathUtils.degToRad(ARM_SHAPES.crossed.elbow);
    const fingers = b.leftIndexProximal.rotation;
    for (let i = 0; i < 100; i++) live.apply(crossed, 0.1);

    live.apply({ ...crossed, actions: [{ kind: 'stretch' }] }, 0.1);
    for (let i = 1; i < 15; i++) live.apply(crossed, 0.1); // 1.5 s into the stretch
    expect(Math.abs(b.leftLowerArm.rotation.y)).toBeLessThanOrEqual(1e-6);
    expect(fingers.z).toBeCloseTo(-MathUtils.degToRad(ARM_SHAPES.crossed.fingers), 6); // the fingers keep their curl

    for (let i = 15; i < 35; i++) live.apply(crossed, 0.1); // 3.5 s
    expect(Math.abs(b.leftLowerArm.rotation.y - elbow)).toBeLessThanOrEqual(1e-2);
  });

  it('reports the head circle of the head bone', () => {
    const root = bone('Root');
    const head = bone('head', root);
    head.position.set(0.1, 1.3, 0);
    const camera = stageCamera();
    const body = createVrmBody(fakeVrm([], head), camera, viewport);

    expect(body.headRegion()).toEqual(headCircle(new Vector3(0.1, 1.3, 0), camera, 400, 600));
  });
});
