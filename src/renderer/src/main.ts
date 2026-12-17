import { createStage } from './scene/stage';
import { DragSession } from './scene/drag-state';
import { HoverTracker } from './scene/hover';
import { loadVrmFromBuffer } from './scene/vrm';
import { createLife } from './scene/life';
import { cursorToNdc } from './scene/look';
import { createVrmBody } from './scene/vrm-body';
import { Behavior, type PointerSample } from './behavior/behavior';
import type { Body } from './behavior/body-intent';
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

/** What feels the mouse (petting, pokes). Exists once the VRM is loaded; before that the mouse only hovers, drags and clicks. */
interface Touchable {
  behavior: Behavior;
  body: Body;
}

function pointerSample(e: MouseEvent): PointerSample {
  return { clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, buttons: e.buttons };
}

function setupPointer(readAlpha: (x: number, y: number) => number, touchable: () => Touchable | null): PointerControl {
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
    // Before the drag check: moves during a drag tell the poke detector that the press moved the window.
    // Only mousemove feeds the behavior (pointermove would report the same move twice).
    const t = touchable();
    if (t) t.behavior.pointerMove(pointerSample(e), t.body.headRegion());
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
    const t = touchable();
    if (t) t.behavior.pointerDown(pointerSample(e), t.body.headRegion()); // a press that starts a drag may be a poke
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
      touchable()?.behavior.pointerUp(pointerSample(at)); // the owner's pointerup / pointercancel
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
  // A double-click (it opens the input) is never a poke.
  window.addEventListener('dblclick', () => touchable()?.behavior.doubleClick());

  return {
    setForced(on) {
      apply(hover.setForced(on));
      if (!on) apply(hover.update(readAlpha(lastMouse.x, lastMouse.y)));
    }
  };
}

async function init(): Promise<void> {
  const stage = createStage(canvas);
  let touchable: Touchable | null = null; // set right after the VRM loads
  const pointer = setupPointer(stage.readAlpha, () => touchable);
  // Subscribe before the (slow) VRM load so the first cursor broadcast is not lost.
  let cursorNdc: Point | null = null;
  window.neko.onCursor((cursor, win) => {
    cursorNdc = cursorToNdc(cursor, win);
  });
  const res = await window.neko.getVrm();
  if (!res.ok) return showError(res.error);
  const vrm = await loadVrmFromBuffer(res.data);
  stage.scene.add(vrm.scene);
  // Before the first frame: the body reads rest rotations (ear bases: their parent's frame) and spring settings once.
  const body = createVrmBody(vrm, stage.camera, () => ({ width: canvas.clientWidth, height: canvas.clientHeight }));
  const behavior = new Behavior({ now: () => performance.now(), onTouch: (t) => window.neko.touch(t) });
  touchable = { behavior, body };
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
  // Order: behavior (this frame's body intent, touch reports) -> life (bones, blink and eyelids, lookAt target)
  // -> body (ears, tail, arms, one-shots on top of life's pose) -> chat (emotion expressions or the touch face,
  // mouth, bubble) -> vrm.update, which applies everything set above. Chat never touches 'blink'; life owns it.
  // The body never touches expressions.
  stage.onFrame((dt) => {
    const intent = behavior.update(dt * 1000, {
      emotion: chat.emotion,
      listening: chat.listening,
      talking: chat.bubbleVisible,
      dozing: dozing && !chat.bubbleVisible,
      busy: chat.busy
    });
    life.setDozing(dozing && !chat.bubbleVisible); // awake while she is talking
    life.update(dt, cursorNdc, { minClosed: intent.eyelids, forceOpen: intent.eyesOpen });
    body.apply(intent, dt);
    chat.setFaceOverride(intent.face);
    chat.update(dt);
    vrm.update(dt);
  });
  console.log(`[overlay] VRM loaded: ${vrm.meta.metaVersion === '1' ? vrm.meta.name : (vrm.meta as { title?: string }).title ?? 'unnamed'}`);
}

init().catch((err) => showError(err instanceof Error ? err.message : String(err)));
