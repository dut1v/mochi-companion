import type { Point } from '../../shared/types';

interface PressState {
  downScreen: Point;
  windowPos: Point;
  exceeded: boolean;
}

export class DragController {
  private state: PressState | null = null;

  constructor(private readonly threshold = 4) {}

  down(screen: Point, windowPos: Point): void {
    this.state = { downScreen: screen, windowPos, exceeded: false };
  }

  move(screen: Point): Point | null {
    const s = this.state;
    if (!s) return null;
    const dx = screen.x - s.downScreen.x;
    const dy = screen.y - s.downScreen.y;
    if (!s.exceeded) {
      if (Math.hypot(dx, dy) <= this.threshold) return null;
      s.exceeded = true;
    }
    return { x: s.windowPos.x + dx, y: s.windowPos.y + dy };
  }

  up(screen: Point): 'click' | 'drag' | null {
    const s = this.state;
    if (!s) return null;
    if (!s.exceeded) {
      const dx = screen.x - s.downScreen.x;
      const dy = screen.y - s.downScreen.y;
      if (Math.hypot(dx, dy) > this.threshold) s.exceeded = true;
    }
    this.state = null;
    return s.exceeded ? 'drag' : 'click';
  }
}
