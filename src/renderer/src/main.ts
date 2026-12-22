import { loadLive2dAvatar } from './live2d/live2d-avatar';
import { DragSession } from './scene/drag-state';
import { HoverTracker } from './scene/hover';
import { cursorToNdc } from './scene/look';
import { loadVrmAvatar } from './scene/vrm-avatar';
import type { Avatar, LoadedAvatar } from './avatar/avatar';
import { Behavior, type PointerSample } from './behavior/behavior';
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

function showError(message: string, advice = 'Right-click \u2192 Quit'): void {
  console.error(`[overlay] ${message}`);
  errorPanel.textContent = `Can't load model: ${message}\n${advice}`;
  errorPanel.style.whiteSpace = 'pre-wrap';
  errorPanel.hidden = false;
  window.neko.setInteractive(true);
}

/** The other body may still work. */
const SWITCH_TO_3D = 'Right-click \u2192 Settings… to switch to 3D';

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

interface PointerControl {
  /** Holds the window interactive (e.g. while typing); false restores hover-based click-through. */
  setForced(on: boolean): void;
}

/** What feels the mouse (petting, pokes). Exists once she is loaded; before that the mouse only hovers, drags and clicks. */
interface Touchable {
  behavior: Behavior;
  avatar: Avatar;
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
    if (t) t.behavior.pointerMove(pointerSample(e), t.avatar.headRegion());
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
    if (t) t.behavior.pointerDown(pointerSample(e), t.avatar.headRegion()); // a press that starts a drag may be a poke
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
  let loaded: LoadedAvatar | null = null;
  let touchable: Touchable | null = null; // set right after she loads
  const readAlpha = (x: number, y: number): number => loaded?.readAlpha(x, y) ?? 0;
  const pointer = setupPointer(readAlpha, () => touchable);
  // Subscribe before the (slow) model load so the first cursor broadcast is not lost.
  let cursorNdc: Point | null = null;
  window.neko.onCursor((cursor, win) => {
    cursorNdc = cursorToNdc(cursor, win);
  });
  const res = await window.neko.getBody();
  if (!res.ok) return showError(res.error, res.kind === 'live2d' ? SWITCH_TO_3D : undefined);
  if (res.kind === 'live2d') {
    try {
      loaded = await loadLive2dAvatar(canvas, res.files);
    } catch (err) {
      return showError(messageOf(err), SWITCH_TO_3D);
    }
  } else {
    loaded = await loadVrmAvatar(canvas, res.data);
  }
  const { avatar, onFrame } = loaded;
  const behavior = new Behavior({ now: () => performance.now(), onTouch: (t) => window.neko.touch(t) });
  touchable = { behavior, avatar };
  const voice = await window.neko.getVoiceConfig();
  const chat = createChat({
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
    if (readAlpha(e.clientX, e.clientY) > 16) chat.open();
  });
  let arriving = true; // her first frame: she waves
  // Order: behavior (this frame's body intent, touch reports) -> chat (settles the emotion, moves the mouth)
  // -> avatar (poses and shows her) -> the bubble, which follows her head.
  onFrame((dt) => {
    const asleep = dozing && !chat.bubbleVisible; // awake while she is talking
    const intent = behavior.update(dt * 1000, {
      emotion: chat.emotion,
      listening: chat.listening,
      talking: chat.bubbleVisible,
      dozing: asleep,
      busy: chat.busy
    });
    chat.update(dt);
    avatar.update(
      {
        intent,
        emotion: intent.face ?? chat.emotion,
        mouth: chat.mouth,
        cursorNdc,
        dozing: asleep,
        talking: chat.bubbleVisible,
        thinking: chat.thinking,
        greet: chat.takeGreeting() || arriving
      },
      dt
    );
    arriving = false;
    chat.placeBubble(avatar.bubbleAnchor());
  });
  console.log(`[overlay] loaded: ${avatar.name}`);
}

init().catch((err) => showError(messageOf(err)));
