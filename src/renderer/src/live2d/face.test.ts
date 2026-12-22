import { describe, expect, it } from 'vitest';
import { FACE_OF, FaceMixer, parseExpression } from './face';

const FRAME_S = 1 / 60;
const presets = { happy: { ParamCheek: 1 }, sad: { ParamCheek: 0, ParamTears: 1 } };
const REST = { ParamCheek: 0.2, ParamTears: 0 };

/** Plays a face for some seconds and returns the last frame's values and the biggest step of ParamCheek. */
function play(mixer: FaceMixer, face: string | null, seconds: number, from = NaN) {
  let last = from;
  let step = 0;
  let values = new Map<string, number>();
  for (let i = 0; i < Math.round(seconds / FRAME_S); i++) {
    mixer.update(face, FRAME_S);
    values = new Map(Object.entries(REST));
    mixer.apply(values);
    const cheek = values.get('ParamCheek')!;
    if (!Number.isNaN(last)) step = Math.max(step, Math.abs(cheek - last));
    last = cheek;
  }
  return { cheek: last, tears: values.get('ParamTears')!, step };
}

describe('FaceMixer', () => {
  it('eases a face in, on top of what the motion set', () => {
    const r = play(new FaceMixer(presets), 'happy', 3, REST.ParamCheek);
    expect(Math.abs(r.cheek - 1)).toBeLessThan(0.01);
    expect(r.step).toBeLessThan(0.1);
  });

  it('goes from one face to another without a jump', () => {
    const mixer = new FaceMixer(presets);
    const a = play(mixer, 'happy', 3);
    const b = play(mixer, 'sad', 3, a.cheek);
    expect(b.step).toBeLessThan(0.1);
    expect(Math.abs(b.cheek)).toBeLessThan(0.01);
    expect(Math.abs(b.tears - 1)).toBeLessThan(0.01);
  });

  it('gives the face back', () => {
    const mixer = new FaceMixer(presets);
    play(mixer, 'happy', 3);
    expect(Math.abs(play(mixer, null, 3).cheek - 0.2)).toBeLessThan(0.01);
  });

  it('an unknown face is no face', () => {
    expect(play(new FaceMixer(presets), 'smug', 1).cheek).toBe(0.2);
  });

  it('leaves out a parameter this frame does not have', () => {
    const mixer = new FaceMixer(presets);
    mixer.update('happy', 10);
    const values = new Map<string, number>();
    mixer.apply(values);
    expect(values.has('ParamCheek')).toBe(false);
  });
});

describe('parseExpression', () => {
  it('reads the values', () => {
    const json = { Type: 'Live2D Expression', Parameters: [{ Id: 'ParamCheek', Value: 1, Blend: 'Overwrite' }] };
    expect(parseExpression(json)).toEqual({ ParamCheek: 1 });
  });

  it.each([
    ['another way of blending', { Parameters: [{ Id: 'ParamCheek', Value: 1, Blend: 'Add' }] }],
    ['no parameters', {}],
    ['a value that is no number', { Parameters: [{ Id: 'ParamCheek', Value: 'x', Blend: 'Overwrite' }] }]
  ])('refuses %s', (_what, json) => {
    expect(() => parseExpression(json)).toThrow('bad exp3.json');
  });
});

it('every emotion has a face or none on purpose', () => {
  expect(FACE_OF).toEqual({
    neutral: null, happy: 'happy', annoyed: 'angry', embarrassed: 'embarrassed', sad: 'sad', surprised: 'surprise', sleepy: 'gentle'
  });
});
