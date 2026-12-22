import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MathUtils, Object3D, PerspectiveCamera } from 'three';
import type { VRM } from '@pixiv/three-vrm';
import { ARM_BREATH_RAD, createLife, type EyeIntent } from './life';

// Random blinks as late as possible (6 s): a blink on the frame a test measures made it fail now and then.
beforeEach(() => void vi.spyOn(Math, 'random').mockReturnValue(1));
afterEach(() => vi.restoreAllMocks());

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

  it('minClosed eases the eyes shut instead of snapping', () => {
    const m = fakeVrm();
    const life = createLife(m.vrm, new PerspectiveCamera());
    const eyes = { minClosed: 0.5, forceOpen: false };
    life.update(0.016, null, eyes);
    expect(m.blink.value).toBeGreaterThan(0);
    expect(m.blink.value).toBeLessThan(0.25);
    let prev = m.blink.value;
    for (let i = 0; i < 60; i++) {
      life.update(0.016, null, eyes);
      expect(m.blink.value).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = m.blink.value;
    }
    expect(m.blink.value).toBeGreaterThanOrEqual(0.49);
  });

  it('the eyelid floor falls back smoothly when minClosed returns to 0', () => {
    const m = fakeVrm();
    const life = createLife(m.vrm, new PerspectiveCamera());
    for (let i = 0; i < 100; i++) life.update(0.016, null, { minClosed: 0.5, forceOpen: false });
    life.update(0.016, null, { minClosed: 0, forceOpen: false });
    expect(m.blink.value).toBeGreaterThan(0.25);
    expect(m.blink.value).toBeLessThan(0.5);
    for (let i = 0; i < 100; i++) life.update(0.016, null, { minClosed: 0, forceOpen: false });
    expect(m.blink.value).toBeLessThan(0.01);
  });

  it('after forceOpen ends with dozing still on, the eyes drift shut gradually', () => {
    const m = fakeVrm();
    const life = createLife(m.vrm, new PerspectiveCamera());
    life.setDozing(true);
    for (let i = 0; i < 18; i++) life.update(0.1, null);
    expect(m.blink.value).toBe(1);
    const dozedPitch = m.head.rotation.x;
    life.update(0.016, null, { minClosed: 0, forceOpen: true });
    expect(m.blink.value).toBe(0);
    life.update(0.016, null, { minClosed: 0, forceOpen: false });
    expect(m.blink.value).toBeGreaterThan(0);
    expect(m.blink.value).toBeLessThan(0.1);
    expect(Math.abs(m.head.rotation.x - dozedPitch)).toBeLessThan(0.05); // the head eases (a snap would be ~0.14), no jump
    for (let i = 0; i < 100; i++) life.update(0.016, null, { minClosed: 0, forceOpen: false });
    expect(m.blink.value).toBe(1);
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
