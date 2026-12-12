import { createStage } from './scene/stage';
import { DragSession } from './scene/drag-state';
import { HoverTracker } from './scene/hover';
import { loadVrmFromBuffer } from './scene/vrm';
import { createLife } from './scene/life';
import { cursorToNdc } from './scene/look';
import { createChat } from './ui/chat-controller';
import { ListenBadge } from './ui/listen-badge';
import { VoiceInput } from './voice/voice-input';
import { MicRecorder } from './voice/recorder';
import type { Point } from '../../shared/types';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const errorPanel = document.getElementById('error') as HTMLDivElement;

// Dropping a file or link must not navigate the overlay away.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.neko.showContextMenu();
});

function showError(message: string): void {
  console.error(`[overlay] ${message}`);
  errorPanel.textContent = `Can't load model: ${message}\nRight-click \u2192 Quit`;
  errorPanel.style.whiteSpace = 'pre-wrap';
  errorPanel.hidden = false;
  window.neko.setInteractive(true);
}

interface PointerControl {
  /** Holds the window interactive (e.g. while typing); false restores hover-based click-through. */
  setForced(on: boolean): void;
}

function setupPointer(readAlpha: (x: number, y: number) => number): PointerControl {
  const hover = new HoverTracker();
  const apply = (state: boolean | null) => {
    if (state !== null) window.neko.setInteractive(state);
  };
  let lastMouse = { x: -1, y: -1 };

  const session = new DragSession();
  let lastScreen = { x: 0, y: 0 };
  let lastClient = { x: 0, y: 0 };
  let pending: { x: number; y: number } | null = null;
  const flushHover = () => {
    const p = pending;
    pending = null;
    if (p && !session.active) apply(hover.update(readAlpha(p.x, p.y)));
  };

  window.addEventListener('mousemove', (e) => {
    lastMouse = { x: e.clientX, y: e.clientY };
    if (session.active) return;
    const schedule = pending === null;
    pending = { x: e.clientX, y: e.clientY };
    if (schedule) requestAnimationFrame(flushHover);
  });

  window.addEventListener('pointerdown', (e) => {
    // Only the canvas starts a drag: the chat input / bubble must not (and must not clear forced state).
    if (e.target !== canvas) return;
    if (e.button !== 0 || session.active || readAlpha(e.clientX, e.clientY) <= 16) return;
    session.begin(e.pointerId);
    lastScreen = { x: e.screenX, y: e.screenY };
    lastClient = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    apply(hover.setForced(true));
    window.neko.dragDown(lastScreen);
  });

  window.addEventListener('pointermove', (e) => {
    if (!session.isOwner(e.pointerId)) return;
    lastScreen = { x: e.screenX, y: e.screenY };
    lastClient = { x: e.clientX, y: e.clientY };
    window.neko.dragMove(lastScreen);
  });

  // pointerId given: only the owning pointer ends the drag. Omitted (blur, lost capture): always ends.
  const end = (pointerId?: number, at?: PointerEvent) => {
    if (!session.end(pointerId)) return;
    if (at) {
      lastScreen = { x: at.screenX, y: at.screenY };
      lastClient = { x: at.clientX, y: at.clientY };
    }
    window.neko.dragUp(lastScreen);
    apply(hover.setForced(false));
    apply(hover.update(readAlpha(lastClient.x, lastClient.y)));
  };
  const onUp = (e: PointerEvent) => end(e.pointerId, e);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  canvas.addEventListener('lostpointercapture', (e) => end(e.pointerId));
  window.addEventListener('blur', () => end());

  return {
    setForced(on) {
      apply(hover.setForced(on));
      if (!on) apply(hover.update(readAlpha(lastMouse.x, lastMouse.y)));
    }
  };
}

async function init(): Promise<void> {
  const stage = createStage(canvas);
  const pointer = setupPointer(stage.readAlpha);
  // Subscribe before the (slow) VRM load so the first cursor broadcast is not lost.
  let cursorNdc: Point | null = null;
  window.neko.onCursor((cursor, win) => {
    cursorNdc = cursorToNdc(cursor, win);
  });
  const res = await window.neko.getVrm();
  if (!res.ok) return showError(res.error);
  const vrm = await loadVrmFromBuffer(res.data);
  stage.scene.add(vrm.scene);
  const life = createLife(vrm, stage.camera);
  const voice = await window.neko.getVoiceConfig();
  const chat = createChat({
    vrm,
    camera: stage.camera,
    root: document.body,
    setWindowForced: (on) => pointer.setForced(on),
    voice
  });
  window.neko.onNotice((n) => chat.notice(n));
  let dozing = false;
  window.neko.onDoze((on) => {
    dozing = on;
  });
  let voiceInput: VoiceInput | null = null;
  window.neko.onQuietInterrupt(() => {
    voiceInput?.cancel();
    chat.closeInput();
    chat.interrupt();
  });
  if (voice.enabled) {
    const badge = new ListenBadge(document.body);
    const vi = new VoiceInput({
      recorder: new MicRecorder({ silenceMs: voice.silenceMs }),
      beforeListen: () => chat.interrupt(),
      submit: (rec) =>
        chat.submit(() => window.neko.sendVoice(rec.audio), { measureFrom: rec.speechEndAt, label: 'end of speech' }),
      notice: (n) => chat.notice(n),
      onListening: (on) => {
        badge.set(on);
        chat.setListening(on);
      }
    });
    voiceInput = vi;
    window.neko.onVoiceHotkey(() => void vi.toggle());
  }
  window.neko.rendererReady();
  window.addEventListener('dblclick', (e) => {
    if (stage.readAlpha(e.clientX, e.clientY) > 16) chat.open();
  });
  // Order: life (bones, blink, lookAt target) -> chat (emotion expressions, bubble) -> vrm.update,
  // which applies everything set above. Chat never touches 'blink'; life owns it.
  stage.onFrame((dt) => {
    life.setDozing(dozing && !chat.bubbleVisible); // awake while she is talking
    life.update(dt, cursorNdc);
    chat.update(dt);
    vrm.update(dt);
  });
  console.log(`[overlay] VRM loaded: ${vrm.meta.metaVersion === '1' ? vrm.meta.name : (vrm.meta as { title?: string }).title ?? 'unnamed'}`);
}

init().catch((err) => showError(err instanceof Error ? err.message : String(err)));
