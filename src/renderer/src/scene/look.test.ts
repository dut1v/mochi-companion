import { describe, expect, it } from 'vitest';
import { cursorToNdc } from './look';

const win = { x: 1000, y: 400, width: 400, height: 600 };

describe('cursorToNdc', () => {
  it('maps the window center to 0,0', () => {
    const p = cursorToNdc({ x: 1200, y: 700 }, win);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(0);
  });
  it('maps the top-left corner to -1,1', () => {
    expect(cursorToNdc({ x: 1000, y: 400 }, win)).toEqual({ x: -1, y: 1 });
  });
  it('clamps far-away cursors', () => {
    expect(cursorToNdc({ x: 9999, y: -9999 }, win)).toEqual({ x: 4, y: 4 });
  });
});
