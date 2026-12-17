import { describe, expect, it } from 'vitest';
import { eyelidWeight } from './eyelids';

describe('eyelidWeight', () => {
  it('eyelids: the strongest closure wins', () => {
    expect(eyelidWeight(0, 1, 0)).toBe(1);
    expect(eyelidWeight(1, 0.3, 0)).toBe(1);
    expect(eyelidWeight(0.2, 0, 0.5)).toBe(0.5);
  });
});
