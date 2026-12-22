import { describe, expect, it } from 'vitest';
import { Attention, type AttentionInput, type AttentionState } from './attention';
import { BlinkScheduler } from './blink';

const FRAME_S = 1 / 60;
const awake: AttentionInput = { cursorNdc: null, minClosed: 0, forceOpen: false, dozing: false };

/** Her first blink comes after 6 s, so it stays out of these tests. */
const attention = () => new Attention(new BlinkScheduler(() => 1));
function run(a: Attention, input: Partial<AttentionInput>, seconds: number): AttentionState {
  let state = a.update(0, { ...awake, ...input });
  for (let i = 0; i < Math.round(seconds / FRAME_S); i++) state = a.update(FRAME_S, { ...awake, ...input });
  return { ...state };
}

describe('Attention', () => {
  it('eases toward the cursor at 6/s', () => {
    const s = run(attention(), { cursorNdc: { x: 1, y: -1 } }, 1);
    expect(Math.abs(s.x - 0.9975)).toBeLessThan(0.002);
    expect(Math.abs(s.y + 0.9975)).toBeLessThan(0.002);
  });

  it('clamps a far cursor to 1', () => {
    const s = run(attention(), { cursorNdc: { x: 9, y: 0 } }, 3);
    expect(s.x).toBeGreaterThan(0.99);
    expect(s.x).toBeLessThanOrEqual(1);
  });

  it('looks ahead without a cursor', () => {
    const a = attention();
    run(a, { cursorNdc: { x: 1, y: 1 } }, 1);
    const s = run(a, {}, 3);
    expect(Math.abs(s.x)).toBeLessThan(0.01);
    expect(Math.abs(s.y)).toBeLessThan(0.01);
  });

  it('dozing lets go of the cursor, drops the head and shuts the eyes', () => {
    const s = run(attention(), { cursorNdc: { x: 1, y: 1 }, dozing: true }, 3);
    expect(Math.abs(s.x)).toBeLessThan(0.01);
    expect(s.drop).toBeGreaterThan(0.99);
    expect(s.closed).toBe(1);
  });

  it('forceOpen wakes her at once', () => {
    const a = attention();
    run(a, { dozing: true }, 3);
    expect(a.update(0.016, { ...awake, dozing: true, forceOpen: true }).closed).toBe(0);
  });

  it('eases the eyelid floor in', () => {
    const a = attention();
    const first = a.update(FRAME_S, { ...awake, minClosed: 0.5 }).closed;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(0.2);
    expect(run(a, { minClosed: 0.5 }, 1).closed).toBeCloseTo(0.5, 2);
  });
});
