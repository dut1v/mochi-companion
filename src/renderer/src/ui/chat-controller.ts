import { Vector3 } from 'three';
import type { Camera } from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { Emotion, Notice, ReplyEvent, VoiceConfig } from '../../../shared/types';
import { ReplyGate } from './reply-gate';
import { blendExpressions, disableMouthOverrides, EMOTION_EXPRESSIONS } from '../scene/expressions';
import { MouthFollower } from '../voice/mouth';
import { SpeechPlayer } from '../voice/player';
import { SpeechBubble } from './bubble';
import { ChatInput } from './chat-input';

// Only these expression keys are driven here; 'blink' (and anything else) belongs to other code.
const EMOTION_KEYS = new Set(Object.values(EMOTION_EXPRESSIONS).flatMap((weights) => Object.keys(weights)));
const HEAD_ANCHOR_OFFSET_M = 0.22; // above the head bone, so the bubble clears the hair
const BUBBLE_GAP_PX = 6;
const THINKING_PLACEHOLDER = '…';
/** How long the bubble stays after the voice finishes. */
export const SPEECH_TAIL_MS = 1500;

function errorText(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return `Something went wrong in my head... (${msg})`;
}

export interface Chat {
  /** Opens the input field (double-click on the model). */
  open(): void;
  /** Shows a system notice (voice status etc.) in the bubble with the given emotion. */
  notice(n: Notice): void;
  /** Per-frame: blends emotion expressions, drives the mouth and keeps the bubble above the head. Call before vrm.update. */
  update(dt: number): void;
  /** Cuts the voice and the current reply short (the user spoke over her). */
  interrupt(): void;
  /** Starts a turn: `start` sends it and returns the turn id. `measureFrom` (performance.now) logs time to first sound. */
  submit(start: () => Promise<number>, opts?: { measureFrom?: number; label?: string }): void;
}

export interface ChatDeps {
  vrm: VRM;
  camera: Camera;
  root: HTMLElement;
  /** Keeps the window interactive (true) or restores click-through (false) while the input is open. */
  setWindowForced(on: boolean): void;
  voice: VoiceConfig;
}

export function createChat({ vrm, camera, root, setWindowForced, voice }: ChatDeps): Chat {
  const bubble = new SpeechBubble(root);
  const input = new ChatInput(root);
  const head = vrm.humanoid.getNormalizedBoneNode('head');
  const anchor = new Vector3();

  let targetEmotion: Emotion = 'neutral';
  let current: Record<string, number> = {};
  const gate = new ReplyGate();

  const player = new SpeechPlayer(voice.volume);
  const mouth = new MouthFollower();
  disableMouthOverrides(vrm.expressionManager ?? { getExpression: () => null }, EMOTION_KEYS);

  input.onClose(() => setWindowForced(false));
  let latestTicket = 0;
  let waiting = false; // the "..." placeholder is showing; the first text/error/done replaces it
  let speechPending = false; // speech-end arrived with audio: hide the bubble once the voice is done
  let turnFailed = false; // the turn ended in an error: late audio / speech-end are ignored
  let measure: { from: number; label: string } | null = null;

  player.onStart(() => {
    if (!measure) return;
    console.log(`[voice] first sound ${Math.round(performance.now() - measure.from)} ms after ${measure.label}`);
    measure = null;
  });
  player.onIdle(() => {
    if (!speechPending) return;
    speechPending = false;
    bubble.finishAfter(SPEECH_TAIL_MS);
  });

  function submit(start: () => Promise<number>, opts?: { measureFrom?: number; label?: string }): void {
    speechPending = false;
    turnFailed = false;
    player.stop();
    measure = opts?.measureFrom !== undefined ? { from: opts.measureFrom, label: opts.label ?? 'submit' } : null;
    bubble.show();
    bubble.setText(THINKING_PLACEHOLDER);
    waiting = true;
    targetEmotion = 'neutral'; // do not carry the previous reply's face into the new turn
    const ticket = gate.beginSubmit();
    latestTicket = ticket;
    start()
      .then((id) => gate.resolve(ticket, id).forEach(handleEvent))
      .catch((err) => {
        console.error('[chat] sendMessage failed:', err);
        if (ticket !== latestTicket) return; // a newer submit owns the bubble now
        handleEvent({ type: 'error', message: errorText(err), requestId: 0 });
      });
  }

  input.onSubmit((text) =>
    submit(() => window.neko.sendMessage(text), { measureFrom: performance.now(), label: 'send' })
  );

  window.neko.onBrainEvent((e) => gate.accept(e).forEach(handleEvent));
  window.neko.onVoiceMuted((muted) => {
    if (muted) player.stop(); // onIdle then starts the bubble's hide timer if the reply was done
  });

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
        // The bubble stays until the voice is done (speech-end / player idle decide when it hides).
        break;
      case 'error':
        waiting = false;
        speechPending = false;
        turnFailed = true;
        player.stop();
        bubble.setText(e.message);
        targetEmotion = 'sad';
        bubble.finish();
        break;
      case 'audio':
        if (!turnFailed) player.enqueue(e.seq, e.wav);
        break;
      case 'speech-end':
        if (turnFailed) break;
        if (e.count === 0) {
          bubble.finish();
        } else {
          speechPending = true;
          player.end(e.count);
        }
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
    submit,
    interrupt() {
      speechPending = false;
      player.stop();
      bubble.hideNow();
      gate.cancel();
      window.neko.interrupt();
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
        manager.setValue('aa', mouth.update(player.level(), dt));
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
