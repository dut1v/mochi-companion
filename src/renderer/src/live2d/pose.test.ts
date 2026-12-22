import { describe, expect, it } from 'vitest';
import type { BodyIntent } from '../behavior/body-intent';
import type { AttentionState } from '../scene/attention';
import { Live2dPose, type PoseFrame } from './pose';

const FRAME_S = 1 / 60;
const AHEAD: AttentionState = { closed: 0, x: 0, y: 0, drop: 0 };
function intent(over: Partial<BodyIntent> = {}): BodyIntent {
  return { ears: 'rest', tail: 'still', arms: 'rest', actions: [], face: null, eyelids: 0, eyesOpen: false, ...over };
}
type Sample = Record<string, number>;
const sample = (f: PoseFrame): Sample => ({ ...Object.fromEntries(f.add), ...Object.fromEntries(f.tail) });

/** Every frame of some seconds; the intent's actions start on the first one. */
function run(pose: Live2dPose, it: BodyIntent, seconds: number, look: Partial<AttentionState> = {}): Sample[] {
  return Array.from({ length: Math.round(seconds / FRAME_S) }, (_, i) =>
    sample(pose.update(i === 0 ? it : { ...it, actions: [] }, { ...AHEAD, ...look }, FRAME_S))
  );
}
const of = (frames: Sample[], id: string) => frames.map((f) => f[id] ?? 0);
const range = (v: number[]) => Math.max(...v) - Math.min(...v);
const biggestStep = (v: number[]) => Math.max(...v.slice(1).map((x, i) => Math.abs(x - v[i]!)));
const signChanges = (v: number[]) => v.slice(1).filter((x, i) => Math.sign(x) !== Math.sign(v[i]!)).length;

describe('where she looks', () => {
  it('never lifts the head toward a cursor above her', () => {
    const ys = Array.from({ length: 41 }, (_, i) => -1 + i * 0.05);
    const frames = ys.map((y) => run(new Live2dPose(), intent(), FRAME_S, { y })[0]!);
    const head = of(frames, 'ParamAngleY');
    const eyes = of(frames, 'ParamEyeBallY');
    expect(Math.max(...head)).toBeLessThanOrEqual(0);
    expect(head[0]).toBeCloseTo(-10, 6);
    expect(biggestStep(head)).toBeLessThanOrEqual(0.5 + 1e-9);
    ys.forEach((y, i) => {
      if (y > 0.001) {
        expect(head[i]).toBeCloseTo(0, 6);
        expect(eyes[i]!).toBeGreaterThan(eyes[i - 1]!);
      }
    });
  });

  it('turns the head up to 20 degrees to the side, eyes with it', () => {
    const f = run(new Live2dPose(), intent(), FRAME_S, { x: 1 })[0]!;
    expect(f.ParamAngleX).toBeCloseTo(20, 6);
    expect(f.ParamEyeBallX!).toBeGreaterThan(0);
  });

  it('stays inside the head limits with mood and a glance on top', () => {
    const it = intent({ arms: 'clasped', actions: [{ kind: 'glance', dir: -1 }] });
    const frames = run(new Live2dPose(), it, 2, { x: -1, y: -1, drop: 1 });
    expect(Math.min(...of(frames, 'ParamAngleX'))).toBeGreaterThanOrEqual(-22);
    expect(Math.min(...of(frames, 'ParamAngleY'))).toBeGreaterThanOrEqual(-14);
  });
});

describe('ears', () => {
  it('perk up when happy and hang when sad', () => {
    const up = run(new Live2dPose(), intent({ ears: 'up' }), 2).at(-1)!;
    const droop = run(new Live2dPose(), intent({ ears: 'droop' }), 2).at(-1)!;
    for (const id of ['ParamEarL', 'ParamEarR']) {
      expect(Math.abs(up[id]! - 10)).toBeLessThan(0.1);
      expect(Math.abs(droop[id]! + 11)).toBeLessThan(0.1);
    }
  });

  it('twitches one ear only', () => {
    const frames = run(new Live2dPose(), intent({ actions: [{ kind: 'ear-twitch', side: 'left' }] }), 0.6);
    expect(Math.min(...of(frames, 'ParamEarL'))).toBeLessThan(-8);
    expect(range(of(frames, 'ParamEarR'))).toBe(0);
  });

  it('a twitch of hanging ears stays inside the range', () => {
    const pose = new Live2dPose();
    run(pose, intent({ ears: 'back' }), 2);
    const frames = run(pose, intent({ ears: 'back', actions: [{ kind: 'ear-twitch', side: 'right' }] }), 0.6);
    expect(Math.min(...of(frames, 'ParamEarR'))).toBeGreaterThanOrEqual(-15);
  });
});

describe('tail', () => {
  it('wags wider and faster than it sways', () => {
    const settled = (tail: BodyIntent['tail']) => {
      const pose = new Live2dPose();
      run(pose, intent({ tail }), 2);
      return of(run(pose, intent({ tail }), 4), 'ParamHairTail');
    };
    const sway = settled('sway');
    const wag = settled('wag');
    expect(range(wag)).toBeGreaterThan(range(sway) * 1.5);
    expect(signChanges(wag)).toBeGreaterThan(signChanges(sway) * 2);
  });

  it('a limp tail hangs still', () => {
    const frames = of(run(new Live2dPose(), intent({ tail: 'limp' }), 3), 'ParamHairTail');
    expect(frames.at(-1)).toBeCloseTo(0.7, 2);
    expect(range(frames.slice(-60))).toBeLessThan(0.01);
  });

  it('blends its modes without a jump, and the tip follows the base', () => {
    const pose = new Live2dPose();
    const frames = [...run(pose, intent({ tail: 'sway' }), 3), ...run(pose, intent({ tail: 'lash' }), 3), ...run(pose, intent(), 1)];
    expect(biggestStep(of(frames, 'ParamHairTail'))).toBeLessThan(0.2);
    expect(biggestStep(of(frames, 'ParamEndTail'))).toBeLessThan(0.2);
    expect(range(of(frames, 'ParamEndTail'))).toBeGreaterThan(range(of(frames, 'ParamHairTail')));
  });

  it('flicks to alternating sides', () => {
    const pose = new Live2dPose();
    const flick = () => {
      const v = of(run(pose, intent({ actions: [{ kind: 'tail-flick' }] }), 1), 'ParamHairTail');
      return v.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
    };
    const [a, b] = [flick(), flick()];
    expect(Math.abs(a)).toBeGreaterThan(0.7);
    expect(Math.sign(a)).toBe(-Math.sign(b));
  });
});

describe('body', () => {
  it('a flinch is as strong as the poke', () => {
    const peak = (strength: number) =>
      Math.max(...of(run(new Live2dPose(), intent({ actions: [{ kind: 'flinch', strength }] }), 0.4), 'ParamShrug'));
    expect(peak(1)).toBeGreaterThan(0.8);
    expect(peak(0.5)).toBeCloseTo(peak(1) / 2, 6);
  });

  it('quick pokes one after another never make the shoulders jump', () => {
    const pose = new Live2dPose();
    const poke = intent({ actions: [{ kind: 'flinch', strength: 1 }] });
    const frames = [...run(pose, poke, 0.1), ...run(pose, poke, 0.1), ...run(pose, poke, 0.5)];
    expect(biggestStep(of(frames, 'ParamShrug'))).toBeLessThan(0.3);
    expect(frames.at(-1)!.ParamShrug ?? 0).toBeCloseTo(0, 6);
  });

  it('shifts her weight to alternating sides', () => {
    const pose = new Live2dPose();
    const mid = () => run(pose, intent({ actions: [{ kind: 'shift' }] }), 1.6)[45]!.ParamHip!;
    expect(mid()).toBeCloseTo(-mid(), 6);
  });

  it('looks aside when embarrassed and sinks when sad', () => {
    const shy = run(new Live2dPose(), intent({ arms: 'clasped' }), 3).at(-1)!;
    expect(shy.ParamAngleX!).toBeLessThan(-6);
    expect(shy.ParamEyeBallX!).toBeLessThan(-0.3);
    const sad = run(new Live2dPose(), intent({ arms: 'droop' }), 3).at(-1)!;
    expect(sad.ParamAngleY!).toBeLessThan(-5);
    expect(sad.ParamShrug!).toBeLessThan(-0.6);
  });

  it('returns to rest: nothing accumulates', () => {
    const pose = new Live2dPose();
    for (const arms of ['crossed', 'clasped', 'droop', 'guard'] as const) {
      run(pose, intent({ arms, ears: 'back', tail: 'lash', actions: [
        { kind: 'ear-twitch', side: 'left' }, { kind: 'tail-flick' }, { kind: 'shift' }, { kind: 'glance', dir: 1 },
        { kind: 'stretch' }, { kind: 'flinch', strength: 1 }
      ] }), 1);
    }
    const last = run(pose, intent(), 10).at(-1)!;
    for (const [id, v] of Object.entries(last)) expect(Math.abs(v), id).toBeLessThan(0.01);
  });
});
