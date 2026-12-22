import { describe, expect, it } from 'vitest';
import { GESTURES, Gestures, type GestureInput, type PlayingGesture } from './gestures';

const FRAME_S = 1 / 60;
const NONE: GestureInput = { crossed: false, thinking: false, dozing: false, greet: false };
const LENGTH = { wave: 2.53, think: 2.9, sulk: 3.6, puff: 3.6 };

/** Plays frames; `input` gets the time since the start of this stretch. */
function run(g: Gestures, seconds: number, input: (t: number) => Partial<GestureInput>): (PlayingGesture | null)[] {
  return Array.from({ length: Math.round(seconds / FRAME_S) }, (_, i) => {
    const p = g.update({ ...NONE, ...input(i * FRAME_S) }, FRAME_S);
    return p && { ...p };
  });
}
/** The gestures one after another, repeats of the same one counted by their restart. */
function order(frames: (PlayingGesture | null)[]): string[] {
  const out: string[] = [];
  let prev: PlayingGesture | null = null;
  for (const p of frames) {
    if (p && (!prev || prev.id !== p.id || p.timeSec < prev.timeSec - 0.5)) out.push(p.id);
    prev = p;
  }
  return out;
}
/** True on one frame only, at time `at`. */
const once = (t: number, at: number): boolean => Math.abs(t - at) < FRAME_S / 2;

describe('thinking', () => {
  it('a quick answer raises no hand', () => {
    const frames = run(new Gestures(LENGTH), 3, (t) => ({ thinking: t < 0.5 }));
    expect(frames.every((p) => p === null)).toBe(true);
  });

  it('keeps the hand at the chin while thinking', () => {
    const frames = run(new Gestures(LENGTH), 20, () => ({ thinking: true })).slice(3 * 60);
    for (const p of frames) {
      expect(p?.id).toBe('think');
      expect(p!.timeSec).toBeGreaterThanOrEqual(1.4);
      expect(p!.timeSec).toBeLessThanOrEqual(1.75);
    }
    const times = frames.map((p) => p!.timeSec);
    expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(0.3); // alive, not frozen
  });

  it('time never jumps', () => {
    const frames = run(new Gestures(LENGTH), 12, (t) => ({ thinking: t < 8 })).filter((p) => p !== null);
    for (let i = 1; i < frames.length; i++) {
      expect(Math.abs(frames[i]!.timeSec - frames[i - 1]!.timeSec)).toBeLessThanOrEqual(FRAME_S + 1e-6);
    }
  });

  it('an answer while the hand rises lets the gesture finish', () => {
    const frames = run(new Gestures(LENGTH), 5, (t) => ({ thinking: t < 1 }));
    expect(order(frames)).toEqual(['think']);
    expect(Math.max(...frames.map((p) => p?.timeSec ?? 0))).toBeGreaterThan(2.85);
    expect(frames.at(-1)).toBeNull();
  });

  it('a second question right after the first raises the hand again', () => {
    const frames = run(new Gestures(LENGTH), 9, (t) => ({ thinking: t < 3 || t > 4 }));
    expect(order(frames)).toEqual(['think', 'think']);
    expect(frames.at(-1)!.timeSec).toBeLessThanOrEqual(1.75);
  });
});

describe('sulking', () => {
  it('an annoyed answer after a long think: the hand goes down, then she sulks', () => {
    const frames = run(new Gestures(LENGTH), 9, (t) => ({ thinking: t < 2, crossed: t >= 2 }));
    expect(order(frames)).toEqual(['think', 'sulk']);
    expect(Math.max(...frames.filter((p) => p?.id === 'think').map((p) => p!.timeSec))).toBeGreaterThan(2.85);
  });

  it('annoyed while she waves: she sulks after it', () => {
    const frames = run(new Gestures(LENGTH), 6, (t) => ({ greet: t === 0, crossed: t >= 1 }));
    expect(order(frames)).toEqual(['wave', 'sulk']);
  });

  it('anger that is over before the hand is down is forgotten', () => {
    const frames = run(new Gestures(LENGTH), 9, (t) => ({ thinking: t < 2, crossed: t >= 2 && t < 2.5 }));
    expect(order(frames)).toEqual(['think']);
  });

  it('staying annoyed is one sulk, not one every 8 s', () => {
    expect(order(run(new Gestures(LENGTH), 30, () => ({ crossed: true })))).toEqual(['sulk']);
  });

  it('annoyed again too soon: no sulk later either', () => {
    const frames = run(new Gestures(LENGTH), 20, (t) => ({ crossed: t < 1 || t >= 5 }));
    expect(order(frames)).toEqual(['sulk']);
  });

  it('pokes never cut an arm gesture', () => {
    const frames = run(new Gestures(LENGTH), 2.5, (t) => ({ greet: t === 0, crossed: Math.round(t / FRAME_S) % 2 === 1 }));
    expect(order(frames)).toEqual(['wave']);
    const times = frames.map((p) => p!.timeSec);
    for (let i = 1; i < times.length; i++) expect(times[i]!).toBeGreaterThan(times[i - 1]!);
  });

  it('alternates sulk and puff, at most once in 8 s', () => {
    const on = (t: number, at: number) => t >= at && t < at + 1;
    const frames = run(new Gestures(LENGTH), 16, (t) => ({ crossed: on(t, 0) || on(t, 5) || on(t, 10) }));
    expect(order(frames)).toEqual(['sulk', 'puff']);
    expect(frames[Math.round(6 / FRAME_S)]).toBeNull();
    expect(frames[Math.round(11 / FRAME_S)]?.id).toBe('puff');
  });

  it('staying cross starts one gesture only', () => {
    expect(order(run(new Gestures(LENGTH), 30, () => ({ crossed: true })))).toEqual(['sulk']);
  });
});

describe('greeting', () => {
  it('waves once', () => {
    const frames = run(new Gestures(LENGTH), 6, (t) => ({ greet: once(t, 1) }));
    expect(order(frames)).toEqual(['wave']);
  });

  it('waits for a free moment, but not for long', () => {
    const soon = run(new Gestures(LENGTH), 8, (t) => ({ crossed: t < 1, greet: once(t, 2) })); // free after 1.6 s
    expect(order(soon)).toEqual(['sulk', 'wave']);
    const late = run(new Gestures(LENGTH), 8, (t) => ({ crossed: t < 1, greet: once(t, 0.3) })); // free after 3.3 s
    expect(order(late)).toEqual(['sulk']);
  });
});

describe('all gestures', () => {
  it.each(['wave', 'sulk'] as const)('%s eases in and out', (id) => {
    const frames = run(new Gestures(LENGTH), 4, (t) => ({ greet: id === 'wave' && t === 0, crossed: id === 'sulk' }));
    const weights = [0, ...frames.map((p) => p?.weight ?? 0)];
    expect(Math.max(...weights)).toBe(1);
    expect(weights.at(-1)).toBe(0);
    for (let i = 1; i < weights.length; i++) expect(Math.abs(weights[i]! - weights[i - 1]!)).toBeLessThanOrEqual(0.1);
  });

  it('starts nothing while dozing, but finishes what began', () => {
    const asleep = run(new Gestures(LENGTH), 5, (t) => ({ dozing: true, thinking: true, crossed: t > 1, greet: once(t, 2) }));
    expect(asleep.every((p) => p === null)).toBe(true);
    const g = new Gestures(LENGTH);
    const frames = run(g, 4, (t) => ({ greet: t === 0, dozing: t > 0.5 }));
    expect(frames[Math.round(2.4 / FRAME_S)]?.id).toBe('wave');
  });

  it('come from the files of the model', () => {
    expect(Object.fromEntries(Object.entries(GESTURES).map(([id, g]) => [id, [g.file, g.arm]]))).toEqual({
      wave: ['motions/wave_gesture.motion3.json', true],
      think: ['motions/think.motion3.json', true],
      sulk: ['motions/custom_sulk.motion3.json', false],
      puff: ['motions/custom_cheek_puff.motion3.json', false]
    });
  });
});
