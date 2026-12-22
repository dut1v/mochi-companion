import { describe, expect, it } from 'vitest';
import { parseMotion } from './motion-clip';

const motion = (curves: { Id: string; Segments: number[]; Target?: string }[], duration = 1) => ({
  Version: 3,
  Meta: { Duration: duration, AreBeziersRestricted: true },
  Curves: curves.map((c) => ({ Target: 'Parameter', ...c }))
});
const one = (segments: number[]) => parseMotion(motion([{ Id: 'P', Segments: segments }]));

describe('parseMotion', () => {
  it('reads a line', () => {
    const clip = one([0, 0, 0, 1, 10]);
    expect(clip.value('P', 0.25)).toBeCloseTo(2.5, 6);
    expect(clip.durationSec).toBe(1);
    expect(clip.ids).toEqual(['P']);
  });

  it('reads a bezier', () => {
    const clip = one([0, 0, 1, 1 / 3, 0, 2 / 3, 1, 1, 1]);
    expect(clip.value('P', 0.5)).toBeCloseTo(0.5, 6);
    expect(clip.value('P', 0.25)).toBeCloseTo(0.15625, 6);
  });

  it('a stepped piece holds the old value until its end', () => {
    const clip = one([0, 0, 2, 1, 5]);
    expect(clip.value('P', 0.99)).toBe(0);
    expect(clip.value('P', 1)).toBe(5);
  });

  it('an inverse stepped piece takes the new value at once', () => {
    const clip = one([0, 0, 3, 1, 5]);
    expect(clip.value('P', 0)).toBe(0);
    expect(clip.value('P', 0.01)).toBe(5);
  });

  it('finds the right piece in a long curve', () => {
    const segments = [0, 0];
    for (let i = 1; i <= 500; i++) segments.push(0, i * 0.01, i);
    const clip = one(segments);
    expect(clip.value('P', 3.215)).toBeCloseTo(321.5, 6);
    expect(clip.value('P', 0.005)).toBeCloseTo(0.5, 6);
    expect(clip.value('P', 4.995)).toBeCloseTo(499.5, 6);
  });

  it('holds the ends and knows nothing of other parameters', () => {
    const clip = one([0, 3, 0, 1, 7]);
    expect(clip.value('P', -1)).toBe(3);
    expect(clip.value('P', 99)).toBe(7);
    expect(clip.value('Q', 0.5)).toBeUndefined();
  });

  it('skips curves that do not drive a parameter', () => {
    const clip = parseMotion(motion([{ Id: 'P', Segments: [0, 1] }, { Id: 'Arm', Segments: [0, 1], Target: 'PartOpacity' }]));
    expect(clip.ids).toEqual(['P']);
    expect(clip.value('P', 0.5)).toBe(1);
  });

  it.each([
    ['nothing in it', {}],
    ['null', null],
    ['a cut-off curve', motion([{ Id: 'P', Segments: [0, 0, 1, 0.3, 0] }])],
    ['an unknown piece', motion([{ Id: 'P', Segments: [0, 0, 7, 1, 1] }])],
    ['a number that is none', motion([{ Id: 'P', Segments: [0, 0, 0, 1, 'x' as unknown as number] }])],
    ['no length', motion([{ Id: 'P', Segments: [0, 0] }], 0)]
  ])('refuses %s', (_what, json) => {
    expect(() => parseMotion(json)).toThrow('bad motion3.json');
  });
});
