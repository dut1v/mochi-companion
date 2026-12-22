import type { Avatar, LoadedAvatar } from '../avatar/avatar';
import type { Attention } from '../scene/attention';
import { loadCubism } from './cubism-runtime';
import { createCubismView, type CubismView } from './cubism-view';
import { FrameGate } from './frame-gate';
import { FrameMixer } from './frame-mixer';
import { placeFigure } from './placement';
import { readRig, type ModelFiles } from './rig';

/** Drawing her more often than this only costs power. */
const MAX_FPS = 60;

/** The drawn body on a view that shows `model`. */
export function createLive2dAvatar(canvas: HTMLCanvasElement, view: CubismView, model: ModelFiles, attention?: Attention): Avatar {
  const { clips, faces, physicsOutputs } = model;
  const mixer = new FrameMixer({ params: view.params, clips, faces, physicsOutputs }, attention);
  const placed = () => placeFigure(canvas.clientWidth, canvas.clientHeight);
  return {
    name: 'Live2D Mochi',
    headRegion: () => placed().head,
    bubbleAnchor: () => placed().bubble,
    update: (frame, dtSec) => view.draw(mixer.next(frame, dtSec), dtSec)
  };
}

/** `files`: path inside the model folder -> bytes. */
export async function loadLive2dAvatar(canvas: HTMLCanvasElement, files: Record<string, Uint8Array>): Promise<LoadedAvatar> {
  const model = readRig(files);
  const view = await createCubismView(canvas, await loadCubism(), model);
  return {
    avatar: createLive2dAvatar(canvas, view, model),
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
