import { describe, expect, it } from 'vitest';
import { bubbleHideDelayMs, noticeHideDelayMs } from './bubble';

describe('bubbleHideDelayMs', () => {
  it('shows short replies for at least 4 seconds', () => expect(bubbleHideDelayMs('Hi')).toBe(4000));
  it('scales with length', () => expect(bubbleHideDelayMs('x'.repeat(100))).toBe(6000));
  it('caps at 15 seconds', () => expect(bubbleHideDelayMs('x'.repeat(1000))).toBe(15000));
});

describe('noticeHideDelayMs', () => {
  it('notices can ask to stay longer', () => {
    expect(noticeHideDelayMs('Press the new key… (Esc to cancel)', 15000)).toBe(15000);
    expect(noticeHideDelayMs('Hi')).toBe(4000);
  });
  it('a short hold does not shorten the normal delay', () => expect(noticeHideDelayMs('x'.repeat(100), 1000)).toBe(6000));
});
