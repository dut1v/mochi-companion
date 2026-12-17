import { describe, expect, it } from 'vitest';
import { MathUtils, Object3D, PerspectiveCamera } from 'three';
import type { VRM } from '@pixiv/three-vrm';
import { ARM_BREATH_RAD, createLife, type EyeIntent } from './life';

/** A model with only a head; records the last blink weight life sets. */
function fakeVrm() {
  const head = new Object3D();
  const blink = { value: -1 };
  const vrm = {
    humanoid: { getNormalizedBoneNode: (name: string) => (name === 'head' ? head : null) },
    lookAt: null,
    expressionManager: {
      setValue(name: string, v: number) {
        if (name === 'blink') blink.value = v;
      }
    }
  } as unknown as VRM;
  return { vrm, head, blink };
}

/** Dozes for 1.8 s in 0.1 s steps: past the 1.5 s doze close, before the first random blink (2 s at the earliest). */
function dozeOff(eyes?: EyeIntent) {
  const m = fakeVrm();
  const life = createLife(m.vrm, new PerspectiveCamera());
  life.setDozing(true);
  for (let i = 0; i < 18; i++) life.update(0.1, null, eyes);
  return m;
}

describe('life eyes', () => {
  it('without eyes dozing closes the eyes and drops the head, as before', () => {
    const { blink, head } = dozeOff();
    expect(blink.value).toBe(1);
    expect(head.rotation.x).toBeGreaterThan(0.05); // +x tilts the head down
  });

  it('forceOpen opens dozing eyes and lifts the dozing head', () => {
    const { blink, head } = dozeOff({ minClosed: 0, forceOpen: true });
    expect(blink.value).toBe(0);
    expect(head.rotation.x).toBe(0);
  });

  it('minClosed keeps the eyes at least that closed', () => {
    const m = fakeVrm();
    const life = createLife(m.vrm, new PerspectiveCamera());
    life.update(0.1, null, { minClosed: 0.5, forceOpen: false });
    expect(m.blink.value).toBe(0.5);
  });
});

describe('life arms', () => {
  it('the arms sway with the breath, mirrored, within ARM_BREATH_RAD', () => {
    const left = new Object3D();
    const right = new Object3D();
    const arms: Record<string, Object3D> = { leftUpperArm: left, rightUpperArm: right };
    const vrm = {
      humanoid: { getNormalizedBoneNode: (name: string) => arms[name] ?? null },
      lookAt: null,
      expressionManager: { setValue() {} }
    } as unknown as VRM;
    const life = createLife(vrm, new PerspectiveCamera());
    const drop = -MathUtils.degToRad(70);

    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < 40; i++) {
      life.update(0.1, null); // 4 s: one breath
      expect(Math.abs(left.rotation.z - drop)).toBeLessThanOrEqual(ARM_BREATH_RAD + 1e-9);
      expect(right.rotation.z).toBe(-left.rotation.z);
      min = Math.min(min, left.rotation.z);
      max = Math.max(max, left.rotation.z);
    }
    expect(max - min).toBeGreaterThan(ARM_BREATH_RAD);
  });
});
