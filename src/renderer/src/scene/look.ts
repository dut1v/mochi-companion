import type { Point, Rect } from '../../../shared/types';

const LIMIT = 4;
const clamp = (v: number): number => Math.max(-LIMIT, Math.min(LIMIT, v));

/** Screen cursor -> NDC relative to the overlay window (y up), clamped to [-4, 4]. */
export function cursorToNdc(cursor: Point, win: Rect): Point {
  const x = ((cursor.x - win.x) / win.width) * 2 - 1;
  const y = -(((cursor.y - win.y) / win.height) * 2 - 1);
  return { x: clamp(x), y: clamp(y) };
}
