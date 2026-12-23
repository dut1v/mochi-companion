import { describe, expect, it } from 'vitest';
import { step } from './grid';

// Two groups: a row of four and a row of two, then a row of three.
const boxes = [
  { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }, { x: 300, y: 0 },
  { x: 0, y: 130 }, { x: 100, y: 130 },
  { x: 0, y: 300 }, { x: 100, y: 300 }, { x: 200, y: 300 }
];

describe('step', () => {
  it('left and right go through all of them, around the ends too', () => {
    expect(step(boxes, 3, 'ArrowRight')).toBe(4);
    expect(step(boxes, 8, 'ArrowRight')).toBe(0);
    expect(step(boxes, 0, 'ArrowLeft')).toBe(8);
  });
  it('up and down go to the nearest one of the next row', () => {
    expect(step(boxes, 1, 'ArrowDown')).toBe(5);
    expect(step(boxes, 3, 'ArrowDown')).toBe(5);
    expect(step(boxes, 5, 'ArrowDown')).toBe(7);
    expect(step(boxes, 8, 'ArrowUp')).toBe(5);
    expect(step(boxes, 4, 'ArrowUp')).toBe(0);
  });
  it('stays where there is no other row, and leaves other keys alone', () => {
    expect(step(boxes, 2, 'ArrowUp')).toBe(2);
    expect(step(boxes, 7, 'ArrowDown')).toBe(7);
    expect(step(boxes, 0, 'Enter')).toBeNull();
  });
});
