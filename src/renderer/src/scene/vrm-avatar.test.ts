import { describe, expect, it } from 'vitest';
import { Object3D, PerspectiveCamera } from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { AvatarFrame } from '../avatar/avatar';
import { createVrmAvatar } from './vrm-avatar';

const FRAME_S = 1 / 60;

/** A model with (or without) a head; records every expression write and the order of calls. */
function fakeVrm(withHead = true) {
  const head = new Object3D();
  head.position.set(0, 1.272, 0);
  const weights: Record<string, number> = {};
  const calls: string[] = [];
  const vrm = {
    meta: { metaVersion: '1', name: 'Test' },
    humanoid: { getNormalizedBoneNode: (name: string) => (name === 'head' && withHead ? head : null) },
    springBoneManager: { joints: new Set() },
    lookAt: null,
    expressionManager: {
      getExpression: () => null,
      setValue(name: string, v: number) {
        weights[name] = v;
        calls.push(name);
      }
    },
    update: () => void calls.push('update')
  } as unknown as VRM;
  return { vrm, weights, calls };
}
function stageCamera(): PerspectiveCamera {
  const camera = new PerspectiveCamera(30, 400 / 600, 0.1, 20);
  camera.position.set(0, 0.95, 4.3);
  camera.lookAt(0, 0.95, 0);
  return camera;
}
const viewport = () => ({ width: 400, height: 600 });
function frame(over: Partial<AvatarFrame> = {}): AvatarFrame {
  return {
    intent: { ears: 'rest', tail: 'still', arms: 'rest', actions: [], face: null, eyelids: 0, eyesOpen: false },
    emotion: 'neutral', mouth: 0, cursorNdc: null, dozing: false, talking: false, thinking: false, greet: false, ...over
  };
}

describe('the VRM avatar', () => {
  it('shows the emotion as expression weights and drives the mouth', () => {
    const { vrm, weights } = fakeVrm();
    const avatar = createVrmAvatar(vrm, stageCamera(), viewport);
    for (let i = 0; i < 60; i++) avatar.update(frame({ emotion: 'annoyed', mouth: 0.4 }), FRAME_S);
    expect(Math.abs(weights.angry! - 0.7)).toBeLessThan(0.01);
    expect(weights.aa).toBe(0.4);
  });

  it('drops the old face to 0 when the emotion changes', () => {
    const { vrm, weights } = fakeVrm();
    const avatar = createVrmAvatar(vrm, stageCamera(), viewport);
    for (let i = 0; i < 60; i++) avatar.update(frame({ emotion: 'annoyed' }), FRAME_S);
    for (let i = 0; i < 180; i++) avatar.update(frame(), FRAME_S);
    expect(weights.angry).toBe(0);
  });

  it('dozing closes the eyes', () => {
    const { vrm, weights } = fakeVrm();
    const avatar = createVrmAvatar(vrm, stageCamera(), viewport);
    for (let i = 0; i < 18; i++) avatar.update(frame({ dozing: true }), 0.1);
    expect(weights.blink).toBe(1);
  });

  it('updates the VRM last', () => {
    const { vrm, calls } = fakeVrm();
    createVrmAvatar(vrm, stageCamera(), viewport).update(frame({ emotion: 'happy' }), FRAME_S);
    expect(calls.filter((c) => c === 'update')).toHaveLength(1);
    expect(calls.at(-1)).toBe('update');
  });

  it('puts the bubble anchor 0.22 m above the head bone', () => {
    const at = createVrmAvatar(fakeVrm().vrm, stageCamera(), viewport).bubbleAnchor()!;
    expect(at.x).toBeCloseTo(200, 1);
    expect(Math.abs(at.y - 158)).toBeLessThan(2);
  });

  it('has no anchor without a head bone', () => {
    expect(createVrmAvatar(fakeVrm(false).vrm, stageCamera(), viewport).bubbleAnchor()).toBeNull();
  });
});
