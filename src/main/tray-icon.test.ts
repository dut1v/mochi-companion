import { describe, expect, it } from 'vitest';
import { trayIconBitmap } from './tray-icon';

describe('trayIconBitmap', () => {
  it('draws an opaque body on a transparent background', () => {
    const b = trayIconBitmap(32);
    expect(b.length).toBe(32 * 32 * 4);
    const alpha = (x: number, y: number) => b[(y * 32 + x) * 4 + 3];
    expect(alpha(16, 20)).toBe(255);
    expect(alpha(0, 31)).toBe(0);
    expect(alpha(0, 0)).toBe(0);
  });

  it('draws the ears above the head', () => {
    const b = trayIconBitmap(32);
    const alpha = (x: number, y: number) => b[(y * 32 + x) * 4 + 3];
    expect(alpha(9, 7)).toBe(255); // left ear
    expect(alpha(23, 7)).toBe(255); // right ear
    expect(alpha(16, 3)).toBe(0); // between the ears
  });
});
