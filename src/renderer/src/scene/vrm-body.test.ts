import { describe, expect, it } from 'vitest';
import { Euler, Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { VRM } from '@pixiv/three-vrm';
import { ACTION_MS, type Body, type BodyAction, type BodyIntent } from '../behavior/body-intent';
import type { SpringJointLike } from './cat-parts';
import { headCircle } from './head-region';
import { LASH_PERIOD_S, SWAY_PERIOD_S, WAG_PERIOD_S, createVrmBody, earOffset, tailForce } from './vrm-body';

const FRAME_S = 1 / 60;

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

  it('reports the head circle of the head bone', () => {
    const root = bone('Root');
    const head = bone('head', root);
    head.position.set(0.1, 1.3, 0);
    const camera = stageCamera();
    const body = createVrmBody(fakeVrm([], head), camera, viewport);

    expect(body.headRegion()).toEqual(headCircle(new Vector3(0.1, 1.3, 0), camera, 400, 600));
  });
});
