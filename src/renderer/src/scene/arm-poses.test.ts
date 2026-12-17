import { describe, expect, it } from 'vitest';
import { MathUtils } from 'three';
import { ARM_SHAPES, THUMB_CURL_FACTOR, armOffsets, blendShape, fingerRotation } from './arm-poses';

describe('arm poses', () => {
  it('rest adds nothing to the arms and only relaxes the fingers', () => {
    const o = armOffsets(ARM_SHAPES.rest, 'left');
    for (const e of Object.values(o)) expect(e).toEqual({ x: 0, y: 0, z: 0 });
    expect(ARM_SHAPES.rest.fingers).toBeGreaterThan(0);
  });

  it('the right arm mirrors the left', () => {
    for (const pose of ['crossed', 'clasped', 'droop', 'guard'] as const) {
      const l = armOffsets(ARM_SHAPES[pose], 'left');
      const r = armOffsets(ARM_SHAPES[pose], 'right');
      for (const b of ['shoulder', 'upperArm', 'lowerArm', 'hand'] as const) {
        expect(r[b].x).toBeCloseTo(l[b].x);
        expect(r[b].y).toBeCloseTo(-l[b].y);
        expect(r[b].z).toBeCloseTo(-l[b].z);
      }
    }
  });

  it('crossed, clasped and guard bring the arms forward; droop lowers the shoulders', () => {
    for (const pose of ['crossed', 'clasped', 'guard'] as const) {
      expect(armOffsets(ARM_SHAPES[pose], 'left').upperArm.y).toBeLessThan(0);
      expect(armOffsets(ARM_SHAPES[pose], 'left').lowerArm.y).toBeLessThan(0);
    }
    expect(armOffsets(ARM_SHAPES.droop, 'left').shoulder.z).toBeLessThan(0);
  });

  it('fingers curl toward the palm, mirrored, the thumb less', () => {
    const l = fingerRotation(20, 'left', false);
    expect(l.z).toBeCloseTo(-MathUtils.degToRad(20));
    expect(fingerRotation(20, 'right', false).z).toBeCloseTo(-l.z);
    expect(fingerRotation(20, 'left', true).z).toBeCloseTo(l.z * THUMB_CURL_FACTOR);
  });

  it('blendShape moves every field by k', () => {
    const half = blendShape(ARM_SHAPES.rest, ARM_SHAPES.crossed, 0.5);
    expect(half.elbow).toBeCloseTo(ARM_SHAPES.crossed.elbow / 2);
    expect(blendShape(ARM_SHAPES.rest, ARM_SHAPES.crossed, 1)).toEqual(ARM_SHAPES.crossed);
  });
});
