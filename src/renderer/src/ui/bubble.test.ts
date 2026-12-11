import { describe, expect, it } from 'vitest';
import { bubbleHideDelayMs } from './bubble';

describe('bubbleHideDelayMs', () => {
  it('shows short replies for at least 4 seconds', () => expect(bubbleHideDelayMs('Hi')).toBe(4000));
  it('scales with length', () => expect(bubbleHideDelayMs('x'.repeat(100))).toBe(6000));
  it('caps at 15 seconds', () => expect(bubbleHideDelayMs('x'.repeat(1000))).toBe(15000));
});
