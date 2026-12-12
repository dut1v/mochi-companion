import { describe, expect, it } from 'vitest';
import { Doze } from './doze';

describe('Doze', () => {
  it('closes in 1.5 s and opens in 0.3 s', () => {
    const d = new Doze();
    d.set(true);
    expect(d.update(0.75)).toBeCloseTo(0.5);
    expect(d.update(0.75)).toBeCloseTo(1);
    expect(d.update(1)).toBe(1);
    d.set(false);
    expect(d.update(0.15)).toBeCloseTo(0.5);
    expect(d.update(1)).toBe(0);
  });

  it('starts awake', () => {
    expect(new Doze().update(1)).toBe(0);
  });

  it('can be interrupted halfway', () => {
    const d = new Doze();
    d.set(true);
    expect(d.update(0.75)).toBeCloseTo(0.5);
    d.set(false);
    expect(d.update(0.06)).toBeCloseTo(0.3);
  });
});
