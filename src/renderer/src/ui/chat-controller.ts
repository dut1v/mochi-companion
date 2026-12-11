import { Vector3 } from 'three';
import type { Camera } from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { Emotion, Notice, ReplyEvent } from '../../../shared/types';
import { ReplyGate } from './reply-gate';
import { blendExpressions, EMOTION_EXPRESSIONS } from '../scene/expressions';
import { SpeechBubble } from './bubble';
import { ChatInput } from './chat-input';

// Only these expression keys are driven here; 'blink' (and anything else) belongs to other code.
const EMOTION_KEYS = new Set(Object.values(EMOTION_EXPRESSIONS).flatMap((weights) => Object.keys(weights)));
const HEAD_ANCHOR_OFFSET_M = 0.22; // above the head bone, so the bubble clears the hair
const BUBBLE_GAP_PX = 6;
const THINKING_PLACEHOLDER = '…';

function errorText(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return `Something went wrong in my head... (${msg})`;
}

export interface Chat {
  /** Opens the input field (double-click on the model). */
  open(): void;
  /** Shows a system notice (voice status etc.) in the bubble with the given emotion. */
  notice(n: Notice): void;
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
  let latestTicket = 0;
  let waiting = false; // the "..." placeholder is showing; the first text/error/done replaces it
  input.onSubmit((text) => {
    bubble.show();
    bubble.setText(THINKING_PLACEHOLDER);
    waiting = true;
    targetEmotion = 'neutral'; // do not carry the previous reply's face into the new turn
    const ticket = gate.beginSubmit();
    latestTicket = ticket;
    window.neko
      .sendMessage(text)
      .then((id) => gate.resolve(ticket, id).forEach(handleEvent))
      .catch((err) => {
        console.error('[chat] sendMessage failed:', err);
        if (ticket !== latestTicket) return; // a newer submit owns the bubble now
        handleEvent({ type: 'error', message: errorText(err), requestId: 0 });
      });
  });

  window.neko.onBrainEvent((e) => gate.accept(e).forEach(handleEvent));

  function handleEvent(e: ReplyEvent): void {
    switch (e.type) {
      case 'emotion':
        targetEmotion = e.emotion;
        break;
      case 'text':
        if (waiting) {
          waiting = false;
          bubble.setText('');
        }
        bubble.append(e.delta);
        break;
      case 'done':
        if (waiting) {
          waiting = false;
          bubble.setText(''); // empty reply: an empty bubble is hidden by CSS
        }
        bubble.finish();
        break;
      case 'error':
        waiting = false;
        bubble.setText(e.message);
        targetEmotion = 'sad';
        bubble.finish();
        break;
      case 'audio':
      case 'speech-end':
        break; // played by the voice player (Task 7)
    }
  }

  return {
    open() {
      setWindowForced(true);
      window.neko.focusWindow(); // renderer window.focus() alone is unreliable for this always-on-top window
      window.focus();
      input.open();
    },
    notice(n) {
      waiting = false;
      bubble.show();
      bubble.setText(n.text);
      targetEmotion = n.emotion;
      bubble.finish();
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
