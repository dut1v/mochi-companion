import { describe, expect, it } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { findCatParts, type SpringJointLike } from './cat-parts';

function bone(name: string, parent?: Object3D): Object3D {
  const o = new Object3D();
  o.name = name;
  parent?.add(o);
  return o;
}
const joint = (b: Object3D): SpringJointLike => ({ bone: b, settings: { gravityDir: new Vector3(0, -1, 0), gravityPower: 0 } });
const names = (joints: SpringJointLike[]): string[] => joints.map((j) => j.bone.name);

describe('findCatParts', () => {
  it("finds the user's model layout: ear bases outside the spring, tail root to tip", () => {
    const root = bone('Root');
    const hips = bone('J_Bip_C_Hips', root);
    const tail1 = bone('J_Opt_C_CatTail1_01', hips);
    const tail2 = bone('J_Opt_C_CatTail2_01', tail1);
    const tail3 = bone('J_Opt_C_CatTail3_01', tail2);
    const head = bone('J_Bip_C_Head', hips);
    const lBase = bone('J_Opt_L_CatEar1_01', head);
    const l2 = bone('J_Opt_L_CatEar2_01', lBase);
    const l2end = bone('J_Opt_L_CatEar2_end_01', l2);
    const rBase = bone('J_Opt_R_CatEar1_01', head);
    const r2 = bone('J_Opt_R_CatEar2_01', rBase);
    const r2end = bone('J_Opt_R_CatEar2_end_01', r2);
    const joints = [tail3, r2end, l2, tail1, l2end, r2, tail2].map(joint);

    const parts = findCatParts(joints);

    expect(parts.leftEar?.side).toBe('left');
    expect(parts.leftEar?.base?.name).toBe('J_Opt_L_CatEar1_01');
    expect(names(parts.leftEar?.joints ?? [])).toEqual(['J_Opt_L_CatEar2_01', 'J_Opt_L_CatEar2_end_01']);
    expect(parts.rightEar?.side).toBe('right');
    expect(parts.rightEar?.base?.name).toBe('J_Opt_R_CatEar1_01');
    expect(names(parts.rightEar?.joints ?? [])).toEqual(['J_Opt_R_CatEar2_01', 'J_Opt_R_CatEar2_end_01']);
    expect(names(parts.tail)).toEqual(['J_Opt_C_CatTail1_01', 'J_Opt_C_CatTail2_01', 'J_Opt_C_CatTail3_01']);
  });

  it('an ear whose spring starts right under the head has no base', () => {
    const head = bone('Head');
    const e1 = bone('Ear_L_1', head);
    const e2 = bone('Ear_L_2', e1);

    const parts = findCatParts([joint(e2), joint(e1)]);

    expect(parts.leftEar?.base).toBeNull();
    expect(names(parts.leftEar?.joints ?? [])).toEqual(['Ear_L_1', 'Ear_L_2']);
    expect(parts.rightEar).toBeNull();
  });

  it('an ear-named parent that is itself a spring joint is not a base', () => {
    const head = bone('Head');
    const e1 = bone('LeftEar1', head);
    const e2 = bone('LeftEar2', e1);

    const parts = findCatParts([joint(e2), joint(e1)]);

    expect(parts.leftEar?.base).toBeNull();
    expect(names(parts.leftEar?.joints ?? [])).toEqual(['LeftEar1', 'LeftEar2']);
  });

  it('a model without ears or tail gives nothing', () => {
    const head = bone('J_Bip_C_Head');
    const h1 = bone('J_Sec_Hair1_01', head);
    const h2 = bone('J_Sec_Hair2_01', head);

    expect(findCatParts([joint(h1), joint(h2)])).toEqual({ leftEar: null, rightEar: null, tail: [] });
  });

  it('skips earrings, hair named after ears and ears without a side', () => {
    const head = bone('Head');
    const parts = findCatParts(
      [bone('Earring_L', head), bone('J_Sec_Hair_L_Ear', head), bone('CatEar_Center', head)].map(joint)
    );

    expect(parts.leftEar).toBeNull();
    expect(parts.rightEar).toBeNull();
  });

  it('ear names: words that only contain "ear" and earrings are not ears', () => {
    const head = bone('Head');
    const notEars = ['Skirt_Rear_L', 'J_Sec_Gear_L', 'Beard_01', 'Beard_L_01', 'EarRing_L', 'earring_L'];
    for (const name of notEars) {
      const parts = findCatParts([joint(bone(name, head))]);
      expect(parts.leftEar, name).toBeNull();
      expect(parts.rightEar, name).toBeNull();
    }
    for (const name of ['ear_L', 'Ear.L', 'J_Opt_L_CatEar2_01']) {
      expect(findCatParts([joint(bone(name, head))]).leftEar?.joints.length, name).toBe(1);
    }
  });

  it('tail names: hair tails are not a tail', () => {
    const hips = bone('J_Bip_C_Hips');
    for (const name of ['J_Sec_Hair_PonyTail_01', 'PonyTail_01', 'TwinTail_L_01']) {
      expect(findCatParts([joint(bone(name, hips))]).tail, name).toEqual([]);
    }
    const t1 = bone('J_Opt_C_CatTail1_01', hips);
    const t8end = bone('J_Opt_C_CatTail8_end_01', t1);
    expect(names(findCatParts([joint(t8end), joint(t1)]).tail)).toEqual(['J_Opt_C_CatTail1_01', 'J_Opt_C_CatTail8_end_01']);
  });
});
