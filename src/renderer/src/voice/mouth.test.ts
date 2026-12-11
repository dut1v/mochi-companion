import { describe, expect, it } from 'vitest';
import { MOUTH_MAX, MouthFollower, levelToMouth } from './mouth';

describe('levelToMouth', () => {
  it('maps rms to mouth opening', () => {
    expect(levelToMouth(0)).toBe(0);
    expect(levelToMouth(0.02)).toBe(0);
    expect(levelToMouth(0.11)).toBeCloseTo(0.4);
    expect(levelToMouth(0.2)).toBeCloseTo(0.8);
    expect(levelToMouth(1)).toBeCloseTo(0.8);
  });
});

describe('MouthFollower', () => {
  it('opens fast', () => {
    const m = new MouthFollower();
    let v = 0;
    for (let i = 0; i < 6; i++) v = m.update(1, 1 / 60);
    expect(v).toBeGreaterThanOrEqual(0.6);
  });

  it('closes slower', () => {
    const m = new MouthFollower();
    for (let i = 0; i < 60; i++) m.update(1, 1 / 60); // fully open (0.8)
    let v = 0;
    for (let i = 0; i < 6; i++) v = m.update(0, 1 / 60);
    expect(v).toBeGreaterThanOrEqual(0.2);
  });

  it('stays within [0, MOUTH_MAX]', () => {
    const m = new MouthFollower();
    for (let i = 0; i < 1000; i++) {
      const v = m.update(Math.random() * 2, Math.random() * 0.1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(MOUTH_MAX);
    }
  });
});
