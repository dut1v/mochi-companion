import { describe, expect, it } from 'vitest';
import { HoverTracker } from './hover';

describe('HoverTracker', () => {
  it('switches only on transitions', () => {
    const h = new HoverTracker(16);
    expect(h.update(0)).toBeNull();
    expect(h.update(200)).toBe(true);
    expect(h.update(180)).toBeNull();
    expect(h.update(10)).toBe(false);
  });
  it('stays interactive while forced', () => {
    const h = new HoverTracker(16);
    expect(h.setForced(true)).toBe(true);
    expect(h.update(0)).toBeNull();
    expect(h.setForced(false)).toBe(false);
  });
});
