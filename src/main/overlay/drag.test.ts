import { describe, expect, it } from 'vitest';
import { DragController } from './drag';

describe('DragController', () => {
  it('treats small movement as a click', () => {
    const d = new DragController(4);
    d.down({ x: 100, y: 100 }, { x: 1000, y: 500 });
    expect(d.move({ x: 102, y: 101 })).toBeNull();
    expect(d.up({ x: 102, y: 101 })).toBe('click');
  });

  it('moves the window by the cursor delta once past the threshold', () => {
    const d = new DragController(4);
    d.down({ x: 100, y: 100 }, { x: 1000, y: 500 });
    expect(d.move({ x: 110, y: 95 })).toEqual({ x: 1010, y: 495 });
    expect(d.up({ x: 110, y: 95 })).toBe('drag');
    expect(d.move({ x: 200, y: 200 })).toBeNull();
    expect(d.up({ x: 0, y: 0 })).toBeNull();
  });

  it('reports drag if the threshold was exceeded earlier in the press', () => {
    const d = new DragController(4);
    d.down({ x: 100, y: 100 }, { x: 1000, y: 500 });
    d.move({ x: 120, y: 100 });
    expect(d.up({ x: 101, y: 100 })).toBe('drag');
  });
});
