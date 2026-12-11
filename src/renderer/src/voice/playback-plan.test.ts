import { describe, expect, it } from 'vitest';
import { PlaybackPlan } from './playback-plan';

describe('PlaybackPlan', () => {
  it('plays in seq order when chunks arrive out of order', () => {
    const p = new PlaybackPlan<string>();
    p.add(1, 'b');
    expect(p.next()).toEqual({ kind: 'wait' });
    p.add(0, 'a');
    expect(p.next()).toEqual({ kind: 'item', item: 'a' });
    expect(p.next()).toEqual({ kind: 'item', item: 'b' });
    expect(p.next()).toEqual({ kind: 'wait' });
    p.end(2);
    expect(p.next()).toEqual({ kind: 'done' });
  });

  it('skips chunks that failed to decode', () => {
    const p = new PlaybackPlan<string>();
    p.add(0, null);
    p.add(1, 'b');
    p.end(2);
    expect(p.next()).toEqual({ kind: 'item', item: 'b' });
    expect(p.next()).toEqual({ kind: 'done' });
  });

  it('done only after end and all consumed', () => {
    const p = new PlaybackPlan<string>();
    p.end(1);
    expect(p.next()).toEqual({ kind: 'wait' });
    p.add(0, 'a');
    expect(p.next()).toEqual({ kind: 'item', item: 'a' });
    expect(p.next()).toEqual({ kind: 'done' });
  });

  it('reset forgets everything', () => {
    const p = new PlaybackPlan<string>();
    p.add(0, 'old');
    p.end(5);
    p.reset();
    p.add(0, 'x');
    p.end(1);
    expect(p.next()).toEqual({ kind: 'item', item: 'x' });
    expect(p.next()).toEqual({ kind: 'done' });
  });
});
