import type { Point, Rect } from '../../shared/types';

/** Where a menu of this size opens for this cursor: beside it, whole inside the work area (which leaves out the taskbar). */
export function placeMenu(cursor: Point, size: { width: number; height: number }, area: Rect): Point {
  const right = area.x + area.width;
  const bottom = area.y + area.height;
  const x = cursor.x + size.width <= right ? cursor.x : Math.min(cursor.x, right) - size.width;
  return {
    x: Math.max(area.x, x),
    y: Math.max(area.y, Math.min(cursor.y, bottom - size.height))
  };
}
