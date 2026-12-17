import type { Object3D, Vector3 } from 'three';

/** The part of a three-vrm spring joint the body needs (VRMSpringBoneJoint fits). */
export interface SpringJointLike {
  bone: Object3D;
  settings: { gravityDir: Vector3; gravityPower: number };
}

export interface EarPart {
  side: 'left' | 'right';
  /** The ear's own root bone outside the spring; null -> the ear is moved by spring force. */
  base: Object3D | null;
  /** Root to tip. */
  joints: SpringJointLike[];
}

export interface CatParts {
  leftEar: EarPart | null;
  rightEar: EarPart | null;
  tail: SpringJointLike[];
}

// "Ear" with a capital E, or "ear" not preceded by a letter (so not Rear, Gear, Beard); never an earring.
const isEarName = (name: string): boolean =>
  /Ear(?![Rr]ing)|(?<![a-zA-Z])ear(?![Rr]ing)/.test(name) && !/hair/i.test(name);
// Hair "tails" (ponytails, twin tails) are not a cat tail.
const isTailName = (name: string): boolean => /tail/i.test(name) && !/hair|pony|twin/i.test(name);
const LEFT = /(^|[^a-z])l([^a-z]|$)|left/i;
const RIGHT = /(^|[^a-z])r([^a-z]|$)|right/i;

function depth(o: Object3D): number {
  let d = 0;
  for (let p = o.parent; p; p = p.parent) d++;
  return d;
}

/** Finds cat ears and a tail among spring joints by bone names. Missing parts are null / empty. */
export function findCatParts(joints: Iterable<SpringJointLike>): CatParts {
  const all = [...joints];
  const springBones = new Set(all.map((j) => j.bone));
  const left: SpringJointLike[] = [];
  const right: SpringJointLike[] = [];
  const tail: SpringJointLike[] = [];
  for (const j of all) {
    const name = j.bone.name;
    if (isEarName(name)) {
      if (LEFT.test(name)) left.push(j);
      else if (RIGHT.test(name)) right.push(j); // an ear without a side is skipped
    } else if (isTailName(name)) {
      tail.push(j);
    }
  }
  const rootToTip = (chain: SpringJointLike[]) => chain.sort((a, b) => depth(a.bone) - depth(b.bone));

  const ear = (side: EarPart['side'], chain: SpringJointLike[]): EarPart | null => {
    if (chain.length === 0) return null;
    rootToTip(chain);
    const parent = chain[0].bone.parent;
    const base = parent && isEarName(parent.name) && !springBones.has(parent) ? parent : null;
    return { side, base, joints: chain };
  };
  return { leftEar: ear('left', left), rightEar: ear('right', right), tail: rootToTip(tail) };
}
