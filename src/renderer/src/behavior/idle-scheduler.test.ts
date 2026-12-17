import { describe, expect, it } from 'vitest';
import { IdleScheduler } from './idle-scheduler';

const seq = (...v: number[]) => () => {
  const x = v.shift();
  if (x === undefined) throw new Error('random drained');
  return x;
};
const free = { dozing: false, engaged: false, reacting: false };

describe('IdleScheduler', () => {
  it('fires the first small action after its interval', () => {
    const s = new IdleScheduler(seq(0, 0.5, /*kind*/ 0.3, /*next*/ 0));
    expect(s.update(19_999, free)).toBeNull();
    expect(s.update(1, free)).toEqual({ kind: 'tail-flick' });
    expect(s.update(19_999, free)).toBeNull();
  });
  it('picks the side of an ear twitch and a glance', () => {
    const s = new IdleScheduler(seq(0, 0.5, 0, 0.2, 0, 0.9, 0.8, 0));
    expect(s.update(20_000, free)).toEqual({ kind: 'ear-twitch', side: 'left' });
    expect(s.update(20_000, free)).toEqual({ kind: 'glance', dir: 1 });
  });
  it('only twitches an ear while dozing, 60-180 s apart', () => {
    const s = new IdleScheduler(seq(0, 0.5, /*side*/ 0.7, /*next*/ 1));
    const dozing = { ...free, dozing: true };
    expect(s.update(20_000, dozing)).toEqual({ kind: 'ear-twitch', side: 'right' });
    expect(s.update(179_999, dozing)).toBeNull();
  });
  it('stretches once free and waits while engaged', () => {
    const s = new IdleScheduler(seq(1, 0, 0, 0, 1, /*stretch next*/ 0));
    expect(s.update(600_000, { ...free, engaged: true })).toEqual({ kind: 'ear-twitch', side: 'left' });
    expect(s.update(1_000, { ...free, engaged: true })).toBeNull();
    expect(s.update(1, free)).toEqual({ kind: 'stretch' });
  });
  it('starts nothing during a touch reaction', () => {
    const s = new IdleScheduler(seq(0, 0.5, /*skipped: next*/ 0));
    expect(s.update(20_000, { ...free, reacting: true })).toBeNull();
    expect(s.update(19_999, free)).toBeNull();
  });
  it('stretch wins over a small action in the same frame', () => {
    // small 20 s, stretch 10 min; both due at 600 s. Draws: stretch next, small next.
    const s = new IdleScheduler(seq(0, 0, /*stretch next*/ 1, /*small next*/ 0));
    expect(s.update(600_000, free)).toEqual({ kind: 'stretch' });
    expect(s.update(19_999, free)).toBeNull();
  });
});
