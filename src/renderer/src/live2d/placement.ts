import type { Point } from '../../../shared/types';
import type { ScreenCircle } from '../behavior/body-intent';

export interface Placement {
  /** Side of the model's square canvas and its left/top corner, client px. */
  side: number;
  left: number;
  top: number;
  head: ScreenCircle;
  /** The bubble's bottom centre goes just above this point. */
  bubble: Point;
}

// The figure inside the model's square canvas, measured on its rest pose with the canvas 960 units wide.
const CANVAS = 960;
const EARS_TOP = 22.5;
const SOLES = 945;
const MIDDLE = 480;
const HEAD_Y = 108;
const HEAD_R = 86;

// Where the 3D body stands in a window 600 px high: tips of the ears and soles, measured on its picture
// (npm run check:live2d prints them).
const WINDOW = 600;
const TOP_AT = 156;
const SOLES_AT = 554;

const SCALE = (SOLES_AT - TOP_AT) / (SOLES - EARS_TOP); // window px per canvas unit
const HEAD_AT = TOP_AT + (HEAD_Y - EARS_TOP) * SCALE;

/** Her eye level as the cursor is measured: -1 the window's bottom, 1 its top. */
export const EYE_LEVEL_NDC = 1 - (2 * HEAD_AT) / WINDOW;

/** Stands her where the 3D body stands, as tall, in the middle of a width x height window (client px). */
export function placeFigure(width: number, height: number): Placement {
  const k = height / WINDOW;
  const scale = SCALE * k;
  const x = width / 2;
  return {
    side: CANVAS * scale,
    left: x - MIDDLE * scale,
    top: TOP_AT * k - EARS_TOP * scale,
    head: { x, y: HEAD_AT * k, r: HEAD_R * scale },
    bubble: { x, y: TOP_AT * k }
  };
}

/** The model's own canvas, as Cubism Core describes it. */
export interface CanvasInfo {
  CanvasWidth: number;
  CanvasHeight: number;
  CanvasOriginX: number;
  CanvasOriginY: number;
  PixelsPerUnit: number;
}

/** Column-major 4x4 matrix from model units to the clip space of a width x height window (client px). */
export function figureMatrix(place: Placement, width: number, height: number, canvas: CanvasInfo): Float32Array {
  const sx = (2 * place.side * canvas.PixelsPerUnit) / (canvas.CanvasWidth * width);
  const sy = (2 * place.side * canvas.PixelsPerUnit) / (canvas.CanvasHeight * height);
  const originX = place.left + (canvas.CanvasOriginX / canvas.CanvasWidth) * place.side;
  const originY = place.top + (canvas.CanvasOriginY / canvas.CanvasHeight) * place.side;
  const tx = (2 * originX) / width - 1;
  const ty = 1 - (2 * originY) / height;
  return new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, 1, 0, tx, ty, 0, 1]);
}
