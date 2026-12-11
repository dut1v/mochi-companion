import { describe, expect, it } from 'vitest';
import { BlinkScheduler } from './blink';

describe('BlinkScheduler', () => {
  it('blinks after the minimum gap with rng=0', () => {
    const b = new BlinkScheduler(() => 0, { minGapMs: 2000, maxGapMs: 6000, blinkMs: 150 });
    expect(b.update(1999)).toBe(0);
    expect(b.update(76)).toBeCloseTo(1, 1); // t=2075, middle of the blink
    expect(b.update(75)).toBe(0); // t=2150, blink finished
    expect(b.update(1999)).toBe(0); // next one not before t=4150
  });

  it('uses the maximum gap with rng=1', () => {
    const b = new BlinkScheduler(() => 1, { minGapMs: 2000, maxGapMs: 6000, blinkMs: 150 });
    expect(b.update(5999)).toBe(0);
    expect(b.update(76)).toBeCloseTo(1, 1);
  });
});
