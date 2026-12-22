import { describe, expect, it } from 'vitest';
import type { AvatarFrame } from '../avatar/avatar';
import type { BodyIntent } from '../behavior/body-intent';
import { Attention } from '../scene/attention';
import { BlinkScheduler } from '../scene/blink';
import type { Emotion } from '../../../shared/types';
import { FrameMixer, SLEEPY_EYELIDS, type MixedFrame, type MochiRig } from './frame-mixer';
import { parseMotion, type MotionClip } from './motion-clip';
import { EYE_LEVEL_NDC } from './placement';

const FRAME_S = 1 / 60;

/** Straight lines through [time, value] points. */
function clip(durationSec: number, curves: Record<string, [number, number][]>): MotionClip {
  return parseMotion({
    Meta: { Duration: durationSec },
    Curves: Object.entries(curves).map(([Id, points]) => ({
      Target: 'Parameter',
      Id,
      Segments: points.flatMap(([t, v], i) => (i === 0 ? [t, v] : [0, t, v]))
    }))
  });
}
const range = (min: number, max: number, def = 0) => ({ min, max, def });
const rig: MochiRig = {
  params: new Map([
    ['ParamAngleX', range(-30, 30)],
    ['ParamAngleY', range(-30, 30)],
    ['ParamEyeBallX', range(-1, 1)],
    ['ParamEyeBallY', range(-1, 1)],
    ['ParamEyeLOpen', range(0, 1, 1)],
    ['ParamEyeROpen', range(0, 1, 1)],
    ['ParamMouthOpenY', range(0, 1)],
    ['ParamCheek', range(0, 1)],
    ['ParamBreath', range(-1, 1)],
    ['ParamArmR', range(0, 90)],
    ['ParamSignR', range(0, 10)],
    ['ParamHairLockL', range(-1, 1, 0.1)]
  ]),
  physicsOutputs: new Set(['ParamHairLockL']),
  clips: {
    idle: clip(4, {
      ParamBreath: [[0, -0.5], [2, 0.5], [4, -0.5]],
      ParamEyeLOpen: [[0, 1], [1, 0], [4, 1]],
      ParamMouthOpenY: [[0, 1], [4, 1]],
      ParamHairLockL: [[0, 1], [4, 1]],
      ParamAngleY: [[0, -2], [4, -2]]
    }),
    talk: clip(3, { ParamBreath: [[0, 0.8], [3, 0.8]], ParamAngleY: [[0, 1], [3, 1]] }),
    wave: clip(2.5, {
      ParamArmR: [[0, 6], [1, 80], [2.5, 6]],
      ParamSignR: [[0, 2], [2.5, 2]],
      ParamAngleY: [[0, 4], [2.5, 4]],
      ParamEyeROpen: [[0, 0], [2.5, 0]],
      ParamMouthOpenY: [[0, 1], [2.5, 1]],
      ParamHairLockL: [[0, 1], [2.5, 1]]
    }),
    think: clip(2.9, { ParamAngleX: [[0, -6], [2.9, -6]], ParamArmR: [[0, 0], [1, 40], [2, 40], [2.9, 0]] }),
    sulk: clip(3.6, { ParamAngleX: [[0, 0], [1.7, 17], [3.6, 0]] }),
    puff: clip(3.6, { ParamCheek: [[0, 0], [1, 1], [3.6, 0]] })
  },
  faces: { happy: { ParamCheek: 0.8 }, angry: { ParamAngleX: 2 } }
};

const REST: BodyIntent = { ears: 'rest', tail: 'still', arms: 'rest', actions: [], face: null, eyelids: 0, eyesOpen: false };
function frame(over: Partial<AvatarFrame> = {}): AvatarFrame {
  return { intent: REST, emotion: 'neutral', mouth: 0, cursorNdc: null, dozing: false, talking: false, thinking: false, greet: false, ...over };
}
/** Her first blink comes after 6 s: long after these tests end, unless they say so. */
const mixer = () => new FrameMixer(rig, new Attention(new BlinkScheduler(() => 1)));
function run(m: FrameMixer, over: Partial<AvatarFrame>, seconds: number): Record<string, number> {
  let last: MixedFrame | null = null;
  for (let i = 0; i < Math.round(seconds / FRAME_S); i++) last = m.next(frame(over), FRAME_S);
  return Object.fromEntries(last!.values);
}

describe('FrameMixer', () => {
  it('breathes with the idle loop, and with the other one while she talks', () => {
    const m = mixer();
    expect(run(m, {}, 2).ParamBreath).toBeCloseTo(0.5, 1);
    expect(run(m, { talking: true }, 4).ParamBreath).toBeCloseTo(0.8, 2);
    // "…" is not talking yet
    expect(run(mixer(), { talking: true, thinking: true }, 0.5).ParamAngleY).toBeCloseTo(-2, 1);
  });

  it('a blink never undoes a wink of the gesture', () => {
    const m = mixer();
    m.next(frame({ greet: true }), FRAME_S);
    const v = run(m, {}, 1);
    expect(v.ParamEyeROpen).toBe(0);
    expect(v.ParamEyeLOpen).toBe(1);
  });

  it('closes both eyes while dozing', () => {
    const v = run(mixer(), { dozing: true }, 3);
    expect([v.ParamEyeLOpen, v.ParamEyeROpen]).toEqual([0, 0]);
  });

  it('half closes the eyes when sleepy', () => {
    expect(run(mixer(), { emotion: 'sleepy' }, 2).ParamEyeLOpen).toBeCloseTo(1 - SLEEPY_EYELIDS, 2);
  });

  it('the mouth follows the voice, not the motions', () => {
    expect(run(mixer(), { mouth: 0.5, greet: true }, 1).ParamMouthOpenY).toBe(0.5);
  });

  it('shows the face of the emotion', () => {
    expect(run(mixer(), { emotion: 'happy' }, 3).ParamCheek).toBeCloseTo(0.8, 2);
  });

  it('looks straight at a cursor on her face', () => {
    const v = run(mixer(), { cursorNdc: { x: 0, y: EYE_LEVEL_NDC } }, 2);
    expect(v.ParamEyeBallY).toBeCloseTo(0, 6);
    expect(run(mixer(), { cursorNdc: { x: 0, y: 1 } }, 2).ParamEyeBallY!).toBeGreaterThan(0.3);
  });

  it('the gesture leads the head', () => {
    const v = run(mixer(), { cursorNdc: { x: 1, y: 0 }, thinking: true }, 2);
    expect(Math.abs(v.ParamAngleX! + 6)).toBeLessThan(0.5);
  });

  it('annoyed crossed arms become a sulk', () => {
    const v = run(mixer(), { intent: { ...REST, arms: 'crossed' } }, 1.7);
    expect(v.ParamAngleX!).toBeGreaterThan(15);
  });

  it('the arm starts at once, the head eases in', () => {
    const m = mixer();
    const before = run(m, {}, 1);
    const first = Object.fromEntries(m.next(frame({ greet: true }), FRAME_S).values);
    expect(first.ParamArmR).toBeCloseTo(6, 6);
    expect(first.ParamSignR).toBe(2);
    expect(Math.abs(first.ParamAngleY! - before.ParamAngleY!)).toBeLessThan(0.5);
  });

  it('leaves the parameters of physics alone', () => {
    expect(run(mixer(), { greet: true }, 1).ParamHairLockL).toBe(0.1);
  });

  it('passes the tail on', () => {
    const m = mixer();
    let widest = 0;
    for (let i = 0; i < 120; i++) {
      const { tail } = m.next(frame({ intent: { ...REST, tail: 'wag' } }), FRAME_S);
      widest = Math.max(widest, Math.abs(tail.get('ParamHairTail')!));
    }
    expect(widest).toBeGreaterThan(0.4);
  });

  it('whatever happens, values are finite, inside their range and never jump', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;
    const m = new FrameMixer(rig, new Attention(new BlinkScheduler(rnd)));
    const emotions: Emotion[] = ['neutral', 'happy', 'annoyed', 'embarrassed', 'sad', 'surprised', 'sleepy'];
    let input = frame();
    let prev = new Map(m.next(input, FRAME_S).values);
    for (let i = 0; i < 1800; i++) {
      if (i % 20 === 0) {
        // As the behavior does it: pokes come at any time, the idle moves never on top of themselves.
        const actions: BodyIntent['actions'] = rnd() < 0.4 ? [{ kind: 'flinch', strength: 1 }] : [];
        if (i % 240 === 0) actions.push(pick([{ kind: 'stretch' }, { kind: 'glance', dir: -1 }] as const));
        const arms = pick(['rest', 'crossed', 'clasped', 'droop', 'guard'] as const);
        input = frame({
          intent: { ...REST, arms, eyelids: pick([0, 0.5]), actions, eyesOpen: rnd() < 0.1 },
          emotion: pick(emotions), cursorNdc: { x: rnd() * 8 - 4, y: rnd() * 8 - 4 },
          dozing: rnd() < 0.2, talking: rnd() < 0.5, thinking: rnd() < 0.5, greet: rnd() < 0.2
        });
      } else input = { ...input, intent: { ...input.intent, actions: [] }, greet: false };
      const { values } = m.next(input, FRAME_S);
      for (const [id, v] of values) {
        const { min, max } = rig.params.get(id)!;
        expect(Number.isFinite(v), id).toBe(true);
        expect(v >= min && v <= max, `${id} = ${v}`).toBe(true);
        // The hand drawing switches at once; so may the eyelids. The arm of the made-up wave starts 6 off its rest.
        if (!/Sign|Eye.Open/.test(id)) expect(Math.abs(v - prev.get(id)!), id).toBeLessThanOrEqual((max - min) / 4);
      }
      prev = new Map(values);
    }
  });

  it('is the same after a long run', () => {
    const m = mixer();
    const still = { ...REST };
    for (let i = 0; i < 10 * 60 * 60; i++) m.next(frame({ intent: still }), FRAME_S);
    const { values } = m.next(frame(), 0);
    const t = (10 * 60) % 4;
    expect(values.get('ParamBreath')).toBeCloseTo(rig.clips.idle.value('ParamBreath', t)!, 2);
    expect(values.get('ParamAngleY')).toBeCloseTo(-2, 6);
    expect(values.get('ParamAngleX')).toBeCloseTo(0, 6);
  });
});
