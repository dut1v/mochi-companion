import { expect, it } from 'vitest';
import { FrameGate } from './frame-gate';

/** Feeds frame times (ms) and collects the seconds each passed frame got. */
function pass(times: number[]): number[] {
  const gate = new FrameGate(60);
  return times.map((t) => gate.next(t)).filter((dt) => dt !== null);
}
const every = (hz: number, count: number) => Array.from({ length: count }, (_, i) => 1000 + (i * 1000) / hz);
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);

it.each([120, 144, 240])('a %i Hz screen gets about 60 frames a second, and no time is lost', (hz) => {
  const dts = pass(every(hz, hz * 2));
  expect(dts.length).toBeGreaterThanOrEqual(118);
  expect(dts.length).toBeLessThanOrEqual(122);
  expect(Math.abs(sum(dts) - 2)).toBeLessThan(2 / 60);
});

it('a 60 Hz screen keeps its frames even when they come unevenly', () => {
  const dts = pass(every(60, 600).map((t, i) => t + (i % 3) - 1));
  expect(dts.length).toBeGreaterThanOrEqual(570);
});

it('a pause does not become one huge step', () => {
  const dts = pass([1000, 1016.7, 6016.7, 6033.4]);
  expect(dts[2]).toBe(0.1);
  expect(dts[3]).toBeCloseTo(0.0167, 3);
});
