import type { Rect } from '../../shared/types';

export const OVERLAY_SIZE = { width: 400, height: 600 };

export function defaultOverlayBounds(
  workArea: Rect,
  size = OVERLAY_SIZE,
  margin = 16,
): Rect {
  return {
    x: workArea.x + workArea.width - size.width - margin,
    y: workArea.y + workArea.height - size.height - margin,
    width: size.width,
    height: size.height,
  };
}

function containsPoint(area: Rect, x: number, y: number): boolean {
  return x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function clampToWorkArea(bounds: Rect, workAreas: Rect[]): Rect {
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const area = workAreas.find((a) => containsPoint(a, cx, cy)) ?? workAreas[0];
  return {
    x: clamp(bounds.x, area.x, area.x + area.width - bounds.width),
    y: clamp(bounds.y, area.y, area.y + area.height - bounds.height),
    width: bounds.width,
    height: bounds.height,
  };
}
