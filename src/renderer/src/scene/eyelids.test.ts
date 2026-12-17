import { describe, expect, it } from 'vitest';
import { eyelidWeight } from './eyelids';

describe('eyelidWeight', () => {
  it('eyelids: the strongest closure wins; forceOpen ignores dozing only', () => {
    expect(eyelidWeight(0, 1, 0, false)).toBe(1);
    expect(eyelidWeight(0, 1, 0, true)).toBe(0);
    expect(eyelidWeight(1, 1, 0, true)).toBe(1); // a blink still blinks
    expect(eyelidWeight(0.2, 0, 0.5, false)).toBe(0.5);
  });
});
