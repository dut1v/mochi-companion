import { createStage } from './scene/stage';
import { HoverTracker } from './scene/hover';
import { loadVrmFromBuffer } from './scene/vrm';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const errorPanel = document.getElementById('error') as HTMLDivElement;

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.neko.showContextMenu();
});

function showError(message: string): void {
  console.error(`[overlay] ${message}`);
  errorPanel.textContent = `Can't load model: ${message}\nRight-click → Quit`;
  errorPanel.style.whiteSpace = 'pre-wrap';
  errorPanel.hidden = false;
  window.neko.setInteractive(true);
}

function setupPointer(readAlpha: (x: number, y: number) => number): void {
  const hover = new HoverTracker();
  const apply = (state: boolean | null) => {
    if (state !== null) window.neko.setInteractive(state);
  };

  let dragging = false;
  let pending: { x: number; y: number } | null = null;
  const flushHover = () => {
    const p = pending;
    pending = null;
    if (p && !dragging) apply(hover.update(readAlpha(p.x, p.y)));
  };

  window.addEventListener('mousemove', (e) => {
    if (dragging) return;
    const schedule = pending === null;
    pending = { x: e.clientX, y: e.clientY };
    if (schedule) requestAnimationFrame(flushHover);
  });

  window.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || readAlpha(e.clientX, e.clientY) <= 16) return;
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    apply(hover.setForced(true));
    window.neko.dragDown({ x: e.screenX, y: e.screenY });
  });

  window.addEventListener('pointermove', (e) => {
    if (dragging) window.neko.dragMove({ x: e.screenX, y: e.screenY });
  });

  const end = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    window.neko.dragUp({ x: e.screenX, y: e.screenY });
    apply(hover.setForced(false));
    apply(hover.update(readAlpha(e.clientX, e.clientY)));
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

async function init(): Promise<void> {
  const stage = createStage(canvas);
  setupPointer(stage.readAlpha);
  const res = await window.neko.getVrm();
  if (!res.ok) return showError(res.error);
  const vrm = await loadVrmFromBuffer(res.data);
  stage.scene.add(vrm.scene);
  stage.onFrame((dt) => vrm.update(dt));
  console.log(`[overlay] VRM loaded: ${vrm.meta.metaVersion === '1' ? vrm.meta.name : (vrm.meta as { title?: string }).title ?? 'unnamed'}`);
}

init().catch((err) => showError(err instanceof Error ? err.message : String(err)));
