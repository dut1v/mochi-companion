import { createStage } from './scene/stage';
import { DragSession } from './scene/drag-state';
import { HoverTracker } from './scene/hover';
import { loadVrmFromBuffer } from './scene/vrm';
import { createLife } from './scene/life';
import { cursorToNdc } from './scene/look';
import type { Point } from '../../shared/types';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const errorPanel = document.getElementById('error') as HTMLDivElement;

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

function setupPointer(readAlpha: (x: number, y: number) => number): void {
  const hover = new HoverTracker();
  const apply = (state: boolean | null) => {
    if (state !== null) window.neko.setInteractive(state);
  };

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
    if (session.active) return;
    const schedule = pending === null;
    pending = { x: e.clientX, y: e.clientY };
    if (schedule) requestAnimationFrame(flushHover);
  });

  window.addEventListener('pointerdown', (e) => {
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
}

async function init(): Promise<void> {
  const stage = createStage(canvas);
  setupPointer(stage.readAlpha);
  const res = await window.neko.getVrm();
  if (!res.ok) return showError(res.error);
  const vrm = await loadVrmFromBuffer(res.data);
  stage.scene.add(vrm.scene);
  const life = createLife(vrm, stage.camera);
  let cursorNdc: Point | null = null;
  window.neko.onCursor((cursor, win) => {
    cursorNdc = cursorToNdc(cursor, win);
  });
  // life sets bones/expressions/lookAt target; vrm.update then applies them.
  stage.onFrame((dt) => {
    life.update(dt, cursorNdc);
    vrm.update(dt);
  });
  console.log(`[overlay] VRM loaded: ${vrm.meta.metaVersion === '1' ? vrm.meta.name : (vrm.meta as { title?: string }).title ?? 'unnamed'}`);
}

init().catch((err) => showError(err instanceof Error ? err.message : String(err)));
