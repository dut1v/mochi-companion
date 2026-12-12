import { describe, expect, it } from 'vitest';
import type { Notice } from '../../../shared/types';
import { NoticeQueue } from './notice-queue';

const n = (text: string): Notice => ({ text, emotion: 'neutral' });
const [n1, n2, n3, n4] = [n('1'), n('2'), n('3'), n('4')];

describe('NoticeQueue', () => {
  it('shows at once when no reply is active', () => {
    const q = new NoticeQueue();
    expect(q.post(n1, false)).toBe(n1);
    expect(q.next()).toBeNull();
  });
  it('waits for the reply, keeps the newest three', () => {
    const q = new NoticeQueue();
    for (const x of [n1, n2, n3, n4]) expect(q.post(x, true)).toBeNull();
    expect([q.next(), q.next(), q.next(), q.next()]).toEqual([n2, n3, n4, null]);
  });
  it('clear empties the queue', () => {
    const q = new NoticeQueue();
    q.post(n1, true);
    q.clear();
    expect(q.next()).toBeNull();
  });
});
