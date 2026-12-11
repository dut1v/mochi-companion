import { createStage } from './scene/stage';
import { loadVrmFromBuffer } from './scene/vrm';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const errorPanel = document.getElementById('error') as HTMLDivElement;
const stage = createStage(canvas);

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.neko.showContextMenu();
});

function showError(message: string): void {
  console.error(`[overlay] ${message}`);
  errorPanel.textContent = `Can't load model: ${message}\nRight-click ? Quit`;
  errorPanel.style.whiteSpace = 'pre-wrap';
  errorPanel.hidden = false;
  window.neko.setInteractive(true);
}

async function init(): Promise<void> {
  const res = await window.neko.getVrm();
  if (!res.ok) return showError(res.error);
  const vrm = await loadVrmFromBuffer(res.data);
  stage.scene.add(vrm.scene);
  stage.onFrame((dt) => vrm.update(dt));
  console.log(`[overlay] VRM loaded: ${vrm.meta.metaVersion === '1' ? vrm.meta.name : (vrm.meta as { title?: string }).title ?? 'unnamed'}`);
}

init().catch((err) => showError(err instanceof Error ? err.message : String(err)));
