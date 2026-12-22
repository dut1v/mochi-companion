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

// Where the 3D body stands: tips of the ears and soles in a window 600 px high.
const WINDOW = 600;
const TOP_AT = 150;
const SOLES_AT = 547;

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
