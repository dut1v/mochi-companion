import { Vector3 } from 'three';
import type { Camera } from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { Emotion, ReplyEvent } from '../../../shared/types';
import { ReplyGate } from './reply-gate';
import { blendExpressions, EMOTION_EXPRESSIONS } from '../scene/expressions';
import { SpeechBubble } from './bubble';
import { ChatInput } from './chat-input';

// Only these expression keys are driven here; 'blink' (and anything else) belongs to other code.
const EMOTION_KEYS = new Set(Object.values(EMOTION_EXPRESSIONS).flatMap((weights) => Object.keys(weights)));
const HEAD_ANCHOR_OFFSET_M = 0.22; // above the head bone, so the bubble clears the hair
const BUBBLE_GAP_PX = 6;

export interface Chat {
  /** Opens the input field (double-click on the model). */
  open(): void;
  /** Per-frame: blends emotion expressions and keeps the bubble above the head. Call before vrm.update. */
  update(dt: number): void;
}

export interface ChatDeps {
  vrm: VRM;
  camera: Camera;
  root: HTMLElement;
  /** Keeps the window interactive (true) or restores click-through (false) while the input is open. */
  setWindowForced(on: boolean): void;
}

export function createChat({ vrm, camera, root, setWindowForced }: ChatDeps): Chat {
  const bubble = new SpeechBubble(root);
  const input = new ChatInput(root);
  const head = vrm.humanoid.getNormalizedBoneNode('head');
  const anchor = new Vector3();

  let targetEmotion: Emotion = 'neutral';
  let current: Record<string, number> = {};
  const gate = new ReplyGate();

  input.onClose(() => setWindowForced(false));
  input.onSubmit((text) => {
    bubble.show();
    const ticket = gate.beginSubmit();
    window.neko
      .sendMessage(text)
      .then((id) => gate.resolve(ticket, id).forEach(handleEvent))
      .catch((err) => console.error('[chat] sendMessage failed:', err));
  });

  window.neko.onBrainEvent((e) => gate.accept(e).forEach(handleEvent));

  function handleEvent(e: ReplyEvent): void {
    switch (e.type) {
      case 'emotion':
        targetEmotion = e.emotion;
        break;
      case 'text':
        bubble.append(e.delta);
        break;
      case 'done':
        bubble.finish();
        break;
      case 'error':
        bubble.setText(e.message);
        targetEmotion = 'sad';
        bubble.finish();
        break;
    }
  }

  return {
    open() {
      setWindowForced(true);
      window.neko.focusWindow(); // renderer window.focus() alone is unreliable for this always-on-top window
      window.focus();
      input.open();
    },
    update(dt) {
      if (!bubble.visible) targetEmotion = 'neutral';

      const next = blendExpressions(current, EMOTION_EXPRESSIONS[targetEmotion], dt);
      const manager = vrm.expressionManager;
      if (manager) {
        for (const key of Object.keys(current)) {
          if (!(key in next) && EMOTION_KEYS.has(key)) manager.setValue(key, 0);
        }
        for (const [key, value] of Object.entries(next)) {
          if (EMOTION_KEYS.has(key)) manager.setValue(key, value);
        }
      }
      current = next;

      if (bubble.visible && head) {
        camera.updateMatrixWorld();
        head.getWorldPosition(anchor);
        anchor.y += HEAD_ANCHOR_OFFSET_M;
        anchor.project(camera);
        const x = ((anchor.x + 1) / 2) * root.clientWidth;
        const y = ((1 - anchor.y) / 2) * root.clientHeight;
        bubble.positionAt(x, y - BUBBLE_GAP_PX);
      }
    }
  };
}
