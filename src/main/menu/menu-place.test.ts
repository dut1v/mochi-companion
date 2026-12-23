import { describe, expect, it } from 'vitest';
import { placeMenu } from './menu-place';

const area = { x: 0, y: 0, width: 1920, height: 1040 };
const size = { width: 320, height: 500 };

describe('placeMenu', () => {
  it('opens to the right of the cursor and below it', () => {
    expect(placeMenu({ x: 600, y: 200 }, size, area)).toEqual({ x: 600, y: 200 });
  });
  it('turns to the left near the right edge', () => {
    expect(placeMenu({ x: 1800, y: 200 }, size, area)).toEqual({ x: 1480, y: 200 });
  });
  it('moves up near the bottom, also from the taskbar below the work area', () => {
    expect(placeMenu({ x: 600, y: 900 }, size, area)).toEqual({ x: 600, y: 540 });
    expect(placeMenu({ x: 1850, y: 1065 }, size, area)).toEqual({ x: 1530, y: 540 });
  });
  it('stays inside a second monitor with its own origin', () => {
    const left = { x: -1280, y: 100, width: 1280, height: 720 };
    expect(placeMenu({ x: -20, y: 110 }, size, left)).toEqual({ x: -340, y: 110 });
    expect(placeMenu({ x: -1275, y: 800 }, size, left)).toEqual({ x: -1275, y: 320 });
  });
  it('a taskbar at the left or the top does not cover it', () => {
    expect(placeMenu({ x: 20, y: 10 }, size, { x: 60, y: 40, width: 1860, height: 1040 })).toEqual({ x: 60, y: 40 });
  });
  it('a screen lower than the menu shows its top', () => {
    expect(placeMenu({ x: 100, y: 300 }, { width: 320, height: 800 }, { x: 0, y: 0, width: 1024, height: 600 })).toEqual({ x: 100, y: 0 });
  });
});
