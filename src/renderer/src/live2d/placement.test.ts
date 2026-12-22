import { expect, it } from 'vitest';
import { EYE_LEVEL_NDC, figureMatrix, placeFigure } from './placement';

it('stands at the bottom, with room for the bubble above', () => {
  const p = placeFigure(400, 600);
  expect(p.side).toBeCloseTo(414.2, 0);
  expect(p.left).toBeCloseTo(-7.1, 0);
  expect(p.top).toBeCloseTo(146.3, 0);
  expect(p.head.x).toBeCloseTo(200, 6);
  expect(p.head.y).toBeCloseTo(192.9, 0);
  expect(p.head.r).toBeCloseTo(37, 0);
  expect(p.bubble).toEqual({ x: 200, y: 156 });
});

it('is the same picture on a bigger window', () => {
  const a = placeFigure(400, 600);
  const b = placeFigure(800, 1200);
  expect(b.side).toBeCloseTo(a.side * 2, 6);
  expect(b.left).toBeCloseTo(a.left * 2, 6);
  expect(b.top).toBeCloseTo(a.top * 2, 6);
  expect(b.head.y).toBeCloseTo(a.head.y * 2, 6);
  expect(b.head.r).toBeCloseTo(a.head.r * 2, 6);
  expect(b.bubble).toEqual({ x: 400, y: 312 });
});

it('the drawing matrix puts the model canvas exactly there', () => {
  const place = placeFigure(400, 600);
  // A canvas 2 units wide and high with its origin a quarter from the left and three quarters down.
  const m = figureMatrix(place, 400, 600, { CanvasWidth: 960, CanvasHeight: 960, CanvasOriginX: 240, CanvasOriginY: 720, PixelsPerUnit: 480 });
  const onScreen = (x: number, y: number) => [
    ((m[0]! * x + m[12]! + 1) / 2) * 400,
    ((1 - (m[5]! * y + m[13]!)) / 2) * 600
  ];
  const [left, top] = onScreen(-0.5, 1.5);
  expect(left).toBeCloseTo(place.left, 3);
  expect(top).toBeCloseTo(place.top, 3);
  const [right, bottom] = onScreen(1.5, -0.5);
  expect(right).toBeCloseTo(place.left + place.side, 3);
  expect(bottom).toBeCloseTo(place.top + place.side, 3);
});

it('knows how high her eyes are', () => {
  const { head } = placeFigure(400, 600);
  expect(EYE_LEVEL_NDC).toBeCloseTo(1 - (2 * head.y) / 600, 6);
});
