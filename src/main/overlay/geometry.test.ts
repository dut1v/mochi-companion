import { describe, expect, it } from 'vitest';
import { defaultOverlayBounds, clampToWorkArea } from './geometry';

describe('overlay geometry', () => {
  const wa = { x: 0, y: 0, width: 1920, height: 1040 };

  it('places the overlay bottom-right with a 16px margin', () =>
    expect(defaultOverlayBounds(wa)).toEqual({ x: 1504, y: 424, width: 400, height: 600 }));

  it('pulls a window that is far off-screen back in', () =>
    expect(clampToWorkArea({ x: 5000, y: 300, width: 400, height: 600 }, [wa])).toEqual({
      x: 1520,
      y: 300,
      width: 400,
      height: 600,
    }));

  it('pushes a window that hangs off the bottom edge up', () =>
    expect(clampToWorkArea({ x: 100, y: 900, width: 400, height: 600 }, [wa])).toEqual({
      x: 100,
      y: 440,
      width: 400,
      height: 600,
    }));

  it('keeps a window on a secondary monitor to the left', () => {
    const left = { x: -1920, y: 0, width: 1920, height: 1040 };
    expect(clampToWorkArea({ x: -1000, y: 100, width: 400, height: 600 }, [wa, left])).toEqual({
      x: -1000,
      y: 100,
      width: 400,
      height: 600,
    });
  });
});
