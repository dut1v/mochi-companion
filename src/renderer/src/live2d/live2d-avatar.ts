import type { LoadedAvatar } from '../avatar/avatar';
import { loadCubism } from './cubism-runtime';
import { createCubismView } from './cubism-view';
import { FrameGate } from './frame-gate';
import { FrameMixer } from './frame-mixer';
import { placeFigure } from './placement';
import { readRig } from './rig';

/** Drawing her more often than this only costs power. */
const MAX_FPS = 60;

/** The drawn body. `files`: path inside the model folder -> bytes. */
export async function loadLive2dAvatar(canvas: HTMLCanvasElement, files: Record<string, Uint8Array>): Promise<LoadedAvatar> {
  const model = readRig(files);
  const view = await createCubismView(canvas, await loadCubism(), model);
  const mixer = new FrameMixer({
    params: view.params,
    physicsOutputs: model.physicsOutputs,
    clips: model.clips,
    faces: model.faces
  });
  const placed = () => placeFigure(canvas.clientWidth, canvas.clientHeight);

  return {
    avatar: {
      name: 'Live2D Mochi',
      headRegion: () => placed().head,
      bubbleAnchor: () => placed().bubble,
      update: (frame, dtSec) => view.draw(mixer.next(frame, dtSec), dtSec)
    },
    readAlpha: view.readAlpha,
    onFrame(cb) {
      const gate = new FrameGate(MAX_FPS);
      const tick = (nowMs: number) => {
        requestAnimationFrame(tick);
        const dtSec = gate.next(nowMs);
        if (dtSec !== null) cb(dtSec);
      };
      requestAnimationFrame(tick);
    }
  };
}
