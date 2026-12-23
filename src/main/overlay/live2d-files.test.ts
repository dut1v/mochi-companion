import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Cut } from '../../shared/outfits';
import { CUT_DIRS, cardFile, faceFile, lookFile, outfitsHere, readCard, readFaces, readLive2dFiles } from './live2d-files';

let root: string;
const VEST = CUT_DIRS.vest;
const write = (path: string, content: string | Buffer) => {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
};
const put = (path: string, content: string | Buffer, cut: Cut = 'vest') => write(join(CUT_DIRS[cut], path), content);
const REFS = {
  Moc: 'Mochi.moc3',
  Textures: ['Mochi.2048/atlas0.png'],
  Physics: 'Mochi.physics3.json',
  DisplayInfo: 'Mochi.cdi3.json',
  Expressions: [{ Name: 'happy', File: 'expressions/happy.exp3.json' }],
  Motions: { Idle: [{ File: 'motions/S.motion3.json' }], Motion: [{ File: 'motions/think.motion3.json' }] }
};
const putModel = (refs: object = REFS, cut: Cut = 'vest') =>
  put('Mochi.model3.json', `\uFEFF${JSON.stringify({ Version: 3, FileReferences: refs })}`, cut);
/** The smallest model that reads: its moc says which cut it is. */
const putDress = () => {
  putModel({ Moc: 'Mochi.moc3', Textures: ['atlas0.png'] }, 'dress');
  put('atlas0.png', 'lavender', 'dress');
  put('Mochi.moc3', 'dress', 'dress');
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'neko-l2d-'));
  putModel();
  put('Mochi.moc3', Buffer.concat([Buffer.from('MOC3'), Buffer.alloc(12)]));
  put('Mochi.2048/atlas0.png', 'png');
  put('Mochi.physics3.json', '{}');
  put('Mochi.cdi3.json', '{}');
  put('expressions/happy.exp3.json', '{"Parameters":[]}');
  put('motions/S.motion3.json', '{"a":1}');
  put('motions/think.motion3.json', '{"b":2}');
});

describe('readLive2dFiles', () => {
  it('reads the model and everything it names, except the editor names', () => {
    const r = readLive2dFiles(root, 'vest');
    if (!r.ok) throw new Error('not read');
    expect(Object.keys(r.files).sort()).toEqual([
      'Mochi.2048/atlas0.png',
      'Mochi.moc3',
      'Mochi.model3.json',
      'Mochi.physics3.json',
      'expressions/happy.exp3.json',
      'motions/S.motion3.json',
      'motions/think.motion3.json'
    ]);
    expect(new TextDecoder().decode(r.files['motions/think.motion3.json'])).toBe('{"b":2}');
    // Nothing but the file itself travels to the page: no shared memory behind small files.
    for (const bytes of Object.values(r.files)) expect(bytes.buffer.byteLength).toBe(bytes.byteLength);
  });

  it.each(['../secret.txt', 'motions/../../secret.txt', 'C:/secret.txt', '/secret.txt', '\\\\pc\\share\\x', 5])(
    'refuses to read %j',
    (Moc) => {
      writeFileSync(join(root, VEST, '..', 'secret.txt'), 'secret');
      putModel({ ...REFS, Moc });
      const r = readLive2dFiles(root, 'vest');
      expect(r).toEqual({ ok: false, error: 'the model file names a file outside its folder' });
    }
  );

  it('names a missing file without the folder it was looked for in', () => {
    rmSync(join(root, VEST, 'Mochi.moc3'));
    const r = readLive2dFiles(root, 'vest');
    if (r.ok) throw new Error('read');
    expect(r.error).toContain('Mochi.moc3');
    expect(r.error).not.toContain(root);
  });

  it('a copy without her says so in plain words', () => {
    rmSync(join(root, VEST), { recursive: true });
    expect(readLive2dFiles(root, 'vest')).toEqual({ ok: false, error: 'this copy has no Mochi in models/live2d/mochi' });
  });

  it('a broken model file is an error, not a crash', () => {
    put('Mochi.model3.json', '{"FileReferences"');
    expect(readLive2dFiles(root, 'vest')).toMatchObject({ ok: false });
    put('Mochi.model3.json', 'null');
    expect(readLive2dFiles(root, 'vest')).toMatchObject({ ok: false });
  });
});

describe('outfits', () => {
  const moc = (r: ReturnType<typeof readLive2dFiles>) => (r.ok ? new TextDecoder().decode(r.files['Mochi.moc3']) : r.error);

  it('reads the outfit it is asked for', () => {
    putDress();
    expect(moc(readLive2dFiles(root, 'dress'))).toBe('dress');
    expect(moc(readLive2dFiles(root, 'vest'))).toMatch(/^MOC3/);
  });

  it('knows which outfits this copy has', () => {
    expect(outfitsHere(root)).toEqual(['vest']);
    putDress();
    expect(outfitsHere(root)).toEqual(['vest', 'dress']);
    rmSync(join(root, VEST), { recursive: true });
    expect(outfitsHere(root)).toEqual(['dress']);
  });

  it('an outfit that is missing or broken: she comes in the other one, and the log says why', () => {
    const log = vi.fn();
    expect(moc(readLive2dFiles(root, 'dress', log))).toMatch(/^MOC3/);
    expect(log).toHaveBeenCalledWith('[overlay] no dress (this copy has no Mochi in models/live2d/mochi-dress): showing the vest');
    putDress();
    rmSync(join(root, CUT_DIRS.dress, 'Mochi.moc3'));
    expect(moc(readLive2dFiles(root, 'dress', log))).toMatch(/^MOC3/);
    expect(log).toHaveBeenLastCalledWith('[overlay] no dress (cannot read Mochi.moc3: ENOENT): showing the vest');
  });

  it('with no outfit at all the error is about the one that was asked for', () => {
    rmSync(join(root, VEST), { recursive: true });
    expect(moc(readLive2dFiles(root, 'dress'))).toBe('this copy has no Mochi in models/live2d/mochi-dress');
  });
});

describe('looks: the same model in other colours', () => {
  const text = (r: ReturnType<typeof readLive2dFiles>, name: string) => (r.ok ? new TextDecoder().decode(r.files[name]) : r.error);
  const putLook = () => write(lookFile('dress-night')!, 'night');

  it('a drawn outfit has no picture of its own colours, a look has one', () => {
    expect([lookFile('vest'), lookFile('dress')]).toEqual([null, null]);
    expect(lookFile('dress-night')).toBe('models/live2d/looks/dress-night.png');
  });

  it('is the model of its cut with its own picture in place of the texture', () => {
    putDress();
    putLook();
    const night = readLive2dFiles(root, 'dress-night');
    expect(text(night, 'Mochi.moc3')).toBe('dress');
    expect(text(night, 'atlas0.png')).toBe('night');
    if (night.ok) expect(Object.keys(night.files).sort()).toEqual(['Mochi.moc3', 'Mochi.model3.json', 'atlas0.png']);
    expect(text(readLive2dFiles(root, 'dress'), 'atlas0.png')).toBe('lavender');
  });

  it('is here only with both its picture and its model', () => {
    putLook();
    expect(outfitsHere(root)).toEqual(['vest']);
    putDress();
    expect(outfitsHere(root)).toEqual(['vest', 'dress', 'dress-night']);
    rmSync(join(root, lookFile('dress-night')!));
    expect(outfitsHere(root)).toEqual(['vest', 'dress']);
  });

  it('without its picture she keeps the cut and comes in the drawn colours', () => {
    putDress();
    const log = vi.fn();
    expect(text(readLive2dFiles(root, 'dress-night', log), 'atlas0.png')).toBe('lavender');
    expect(log).toHaveBeenCalledWith(
      '[overlay] no dress-night (cannot read models/live2d/looks/dress-night.png: ENOENT): showing the dress'
    );
  });

  it('without its model she comes in the other cut', () => {
    putLook();
    expect(text(readLive2dFiles(root, 'dress-night'), 'Mochi.moc3')).toMatch(/^MOC3/);
  });

  it('a model that does not have exactly one texture cannot be put into other colours', () => {
    putModel({ Moc: 'Mochi.moc3', Textures: ['a.png', 'b.png'] }, 'dress');
    put('Mochi.moc3', 'dress', 'dress');
    put('a.png', 'a', 'dress');
    put('b.png', 'b', 'dress');
    putLook();
    const log = vi.fn();
    expect(text(readLive2dFiles(root, 'dress-night', log), 'a.png')).toBe('a');
    expect(log).toHaveBeenCalledWith('[overlay] no dress-night (its model has 2 textures instead of one): showing the dress');
  });

  it('the picture on its card, when there is one', () => {
    expect(readCard(root, 'dress-night')).toBeNull();
    write(cardFile('dress-night'), 'card');
    const card = readCard(root, 'dress-night');
    expect(new TextDecoder().decode(card!)).toBe('card');
    expect(card!.buffer.byteLength).toBe(4);
  });

  it('her face for every personality that has one', () => {
    expect(readFaces(root)).toEqual({});
    write(faceFile('kuudere'), 'calm');
    const faces = readFaces(root);
    expect(Object.keys(faces)).toEqual(['kuudere']);
    expect(new TextDecoder().decode(faces.kuudere)).toBe('calm');
  });
});
