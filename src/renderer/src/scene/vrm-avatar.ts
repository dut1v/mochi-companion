import { Vector3 } from 'three';
import type { Camera } from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { Avatar, LoadedAvatar } from '../avatar/avatar';
import { blendExpressions, disableMouthOverrides, EMOTION_EXPRESSIONS } from './expressions';
import { createLife } from './life';
import { createStage } from './stage';
import { loadVrmFromBuffer } from './vrm';
import { createVrmBody } from './vrm-body';

// Only these expression keys are driven here; 'blink' belongs to life.
const EMOTION_KEYS = new Set(Object.values(EMOTION_EXPRESSIONS).flatMap((weights) => Object.keys(weights)));
const HEAD_ANCHOR_OFFSET_M = 0.22; // above the head bone, so the bubble clears the hair

function nameOf(vrm: VRM): string {
  return vrm.meta.metaVersion === '1' ? vrm.meta.name : ((vrm.meta as { title?: string }).title ?? 'unnamed');
}

/** The 3D body. Call before the first frame: it reads rest rotations and spring settings once. */
export function createVrmAvatar(vrm: VRM, camera: Camera, viewport: () => { width: number; height: number }): Avatar {
  const body = createVrmBody(vrm, camera, viewport);
  const life = createLife(vrm, camera);
  const head = vrm.humanoid.getNormalizedBoneNode('head');
  const anchor = new Vector3();
  let weights: Record<string, number> = {};
  disableMouthOverrides(vrm.expressionManager ?? { getExpression: () => null }, EMOTION_KEYS);

  return {
    name: `VRM ${nameOf(vrm)}`,
    headRegion: () => body.headRegion(),
    bubbleAnchor() {
      if (!head) return null;
      camera.updateMatrixWorld();
      head.getWorldPosition(anchor);
      anchor.y += HEAD_ANCHOR_OFFSET_M;
      anchor.project(camera);
      const { width, height } = viewport();
      return { x: ((anchor.x + 1) / 2) * width, y: ((1 - anchor.y) / 2) * height };
    },
    // Order: life (bones, blink and eyelids, lookAt target) -> body (ears, tail, arms, one-shots on top of life's
    // pose) -> face and mouth -> vrm.update, which applies everything set above.
    update(frame, dt) {
      const { intent } = frame;
      life.setDozing(frame.dozing);
      life.update(dt, frame.cursorNdc, { minClosed: intent.eyelids, forceOpen: intent.eyesOpen });
      body.apply(intent, dt);
      const next = blendExpressions(weights, EMOTION_EXPRESSIONS[frame.emotion], dt);
      const manager = vrm.expressionManager;
      if (manager) {
        for (const key of Object.keys(weights)) if (!(key in next)) manager.setValue(key, 0);
        for (const [key, value] of Object.entries(next)) manager.setValue(key, value);
        manager.setValue('aa', frame.mouth);
      }
      weights = next;
      vrm.update(dt);
    }
  };
}

export async function loadVrmAvatar(canvas: HTMLCanvasElement, data: Uint8Array): Promise<LoadedAvatar> {
  const stage = createStage(canvas);
  const vrm = await loadVrmFromBuffer(data);
  stage.scene.add(vrm.scene);
  const avatar = createVrmAvatar(vrm, stage.camera, () => ({ width: canvas.clientWidth, height: canvas.clientHeight }));
  return { avatar, readAlpha: stage.readAlpha, onFrame: stage.onFrame };
}
