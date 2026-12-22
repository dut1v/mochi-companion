import type { Avatar, LoadedAvatar } from '../avatar/avatar';
import type { Attention } from '../scene/attention';
import { loadCubism } from './cubism-runtime';
import { createCubismView, type CubismView } from './cubism-view';
import { CALM_FPS, FrameGate, FramePace } from './frame-gate';
import { FrameMixer } from './frame-mixer';
import { placeFigure } from './placement';
import { readRig, type ModelFiles } from './rig';

/** The drawn body on a view that shows `model`. */
export function createLive2dAvatar(
  canvas: HTMLCanvasElement,
  view: CubismView,
  model: ModelFiles,
  attention?: Attention
): Avatar & { readonly fps: number } {
  const { clips, faces, physicsOutputs } = model;
  const mixer = new FrameMixer({ params: view.params, clips, faces, physicsOutputs }, attention);
  const pace = new FramePace(view.params);
  let fps = CALM_FPS;
  const placed = () => placeFigure(canvas.clientWidth, canvas.clientHeight);
  return {
    name: 'Live2D Mochi',
    headRegion: () => placed().head,
    bubbleAnchor: () => placed().bubble,
    /** Frames a second she needs now. */
    get fps() {
      return fps;
    },
    update(frame, dtSec) {
      const mixed = mixer.next(frame, dtSec);
      fps = pace.next(mixed, dtSec);
      view.draw(mixed, dtSec);
    }
  };
}

/** `files`: path inside the model folder -> bytes. */
export async function loadLive2dAvatar(canvas: HTMLCanvasElement, files: Record<string, Uint8Array>): Promise<LoadedAvatar> {
  const model = readRig(files);
  const view = await createCubismView(canvas, await loadCubism(), model);
  const avatar = createLive2dAvatar(canvas, view, model);
  return {
    avatar,
    readAlpha: view.readAlpha,
    onFrame(cb) {
      const gate = new FrameGate();
      const tick = (nowMs: number) => {
        requestAnimationFrame(tick);
        const dtSec = gate.next(nowMs, avatar.fps);
        if (dtSec !== null) cb(dtSec);
      };
      requestAnimationFrame(tick);
    }
  };
}
