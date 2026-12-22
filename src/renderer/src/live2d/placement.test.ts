import { expect, it } from 'vitest';
import { EYE_LEVEL_NDC, placeFigure } from './placement';

it('stands where the 3D body stands', () => {
  const p = placeFigure(400, 600);
  expect(p.side).toBeCloseTo(413.1, 0);
  expect(p.left).toBeCloseTo(-6.6, 0);
  expect(p.top).toBeCloseTo(140.3, 0);
  expect(p.head.x).toBeCloseTo(200, 6);
  expect(p.head.y).toBeCloseTo(186.8, 0);
  expect(p.head.r).toBeCloseTo(37, 0);
  expect(p.bubble).toEqual({ x: 200, y: 150 });
});

it('is the same picture on a bigger window', () => {
  const a = placeFigure(400, 600);
  const b = placeFigure(800, 1200);
  expect(b.side).toBeCloseTo(a.side * 2, 6);
  expect(b.left).toBeCloseTo(a.left * 2, 6);
  expect(b.top).toBeCloseTo(a.top * 2, 6);
  expect(b.head.y).toBeCloseTo(a.head.y * 2, 6);
  expect(b.head.r).toBeCloseTo(a.head.r * 2, 6);
  expect(b.bubble).toEqual({ x: 400, y: 300 });
});

it('knows how high her eyes are', () => {
  const { head } = placeFigure(400, 600);
  expect(EYE_LEVEL_NDC).toBeCloseTo(1 - (2 * head.y) / 600, 6);
});
