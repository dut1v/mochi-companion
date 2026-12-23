import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Outfit } from '../../shared/types';
import { OUTFIT_DIRS, outfitsHere, readLive2dFiles } from './live2d-files';

let root: string;
const VEST = OUTFIT_DIRS.vest;
const put = (path: string, content: string | Buffer, outfit: Outfit = 'vest') => {
  const full = join(root, OUTFIT_DIRS[outfit], path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
};
const REFS = {
  Moc: 'Mochi.moc3',
  Textures: ['Mochi.2048/atlas0.png'],
  Physics: 'Mochi.physics3.json',
  DisplayInfo: 'Mochi.cdi3.json',
  Expressions: [{ Name: 'happy', File: 'expressions/happy.exp3.json' }],
  Motions: { Idle: [{ File: 'motions/S.motion3.json' }], Motion: [{ File: 'motions/think.motion3.json' }] }
};
const putModel = (refs: object = REFS, outfit: Outfit = 'vest') =>
  put('Mochi.model3.json', `\uFEFF${JSON.stringify({ Version: 3, FileReferences: refs })}`, outfit);
/** The smallest model that reads: its moc says which outfit it is. */
const putDress = () => {
  putModel({ Moc: 'Mochi.moc3' }, 'dress');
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
    rmSync(join(root, OUTFIT_DIRS.dress, 'Mochi.moc3'));
    expect(moc(readLive2dFiles(root, 'dress', log))).toMatch(/^MOC3/);
    expect(log).toHaveBeenLastCalledWith('[overlay] no dress (cannot read Mochi.moc3: ENOENT): showing the vest');
  });

  it('with no outfit at all the error is about the one that was asked for', () => {
    rmSync(join(root, VEST), { recursive: true });
    expect(moc(readLive2dFiles(root, 'dress'))).toBe('this copy has no Mochi in models/live2d/mochi-dress');
  });
});
