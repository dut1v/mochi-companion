import { expect, it } from 'vitest';
import { CALM_FPS, FrameGate, FramePace, LINGER_S, LIVELY_FPS } from './frame-gate';
import type { MixedFrame } from './frame-mixer';

/** Feeds frame times (ms) and collects the seconds each passed frame got. */
function pass(times: number[]): number[] {
  const gate = new FrameGate();
  return times.map((t) => gate.next(t, 60)).filter((dt) => dt !== null);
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

it('a new pace counts from the very next frame', () => {
  const gate = new FrameGate();
  const at = (ms: number, fps: number) => gate.next(ms, fps) !== null;
  expect([at(1000, 30), at(1016.7, 30), at(1033.3, 30)]).toEqual([true, false, true]);
  expect([at(1050, 60), at(1066.7, 60), at(1083.3, 30), at(1100, 30)]).toEqual([true, true, false, true]);
});

const DT = 1 / 30;
const params = new Map([
  ['ParamAngleX', { min: -30, max: 30, def: 0 }],
  ['ParamHairTail', { min: -1, max: 1, def: 0 }]
]);
const frame = (angle: number, tail = 0): MixedFrame => ({ values: new Map([['ParamAngleX', angle]]), tail: new Map([['ParamHairTail', tail]]) });

it('slow moves are drawn calmly, fast ones often', () => {
  const pace = new FramePace(params);
  expect(pace.next(frame(0), 0)).toBe(CALM_FPS);
  expect(pace.next(frame(1), DT)).toBe(CALM_FPS); // half of the range a second
  expect(pace.next(frame(5), DT)).toBe(LIVELY_FPS); // two ranges a second
});

it('a wagging tail counts as a fast move', () => {
  const pace = new FramePace(params);
  pace.next(frame(0, 0), 0);
  expect(pace.next(frame(0, 0.2), DT)).toBe(LIVELY_FPS);
});

it('the fast pace stays a little after the last fast move, then ends', () => {
  const pace = new FramePace(params);
  pace.next(frame(0), 0);
  pace.next(frame(5), DT);
  const paces = Array.from({ length: Math.ceil(LINGER_S / DT) + 1 }, () => pace.next(frame(5), DT));
  expect(paces[Math.floor(LINGER_S / DT) - 2]).toBe(LIVELY_FPS);
  expect(paces.at(-1)).toBe(CALM_FPS);
});

it('keeps its own copy: the mixer reuses its maps', () => {
  const pace = new FramePace(params);
  const shared = frame(0);
  pace.next(shared, 0);
  (shared.values as Map<string, number>).set('ParamAngleX', 5);
  expect(pace.next(shared, DT)).toBe(LIVELY_FPS);
});
