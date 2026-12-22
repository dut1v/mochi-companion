import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE2D_DIR, live2dAvailable, readBody, readLive2dFiles } from './live2d-files';

let root: string;
const put = (path: string, content: string | Buffer) => {
  const full = join(root, LIVE2D_DIR, path);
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
const putModel = (refs: object = REFS) => put('Mochi.model3.json', `\uFEFF${JSON.stringify({ Version: 3, FileReferences: refs })}`);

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
    const r = readLive2dFiles(root);
    if (!r.ok || r.kind !== 'live2d') throw new Error('not read');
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
      writeFileSync(join(root, LIVE2D_DIR, '..', 'secret.txt'), 'secret');
      putModel({ ...REFS, Moc });
      const r = readLive2dFiles(root);
      expect(r).toEqual({ ok: false, kind: 'live2d', error: 'the model file names a file outside its folder' });
    }
  );

  it('names a missing file without the folder it was looked for in', () => {
    rmSync(join(root, LIVE2D_DIR, 'Mochi.moc3'));
    const r = readLive2dFiles(root);
    if (r.ok) throw new Error('read');
    expect(r.error).toContain('Mochi.moc3');
    expect(r.error).not.toContain(root);
  });

  it('a broken model file is an error, not a crash', () => {
    put('Mochi.model3.json', '{"FileReferences"');
    expect(readLive2dFiles(root)).toMatchObject({ ok: false });
    put('Mochi.model3.json', 'null');
    expect(readLive2dFiles(root)).toMatchObject({ ok: false });
  });
});

describe('live2dAvailable', () => {
  const all = [
    join('C:\\app', 'models/live2d/mochi', 'Mochi.model3.json'),
    join('C:\\page', 'cubism/live2dcubismcore.min.js'),
    join('C:\\page', 'cubism/framework.js')
  ];
  const ask = (files: string[]) =>
    live2dAvailable({ contentRoot: 'C:\\app', pageDir: 'C:\\page', exists: (p) => files.includes(p) });

  it('needs the model, the core and the framework', () => {
    expect(ask(all)).toBe(true);
    for (const missing of all) expect(ask(all.filter((f) => f !== missing))).toBe(false);
  });
});

describe('readBody', () => {
  const putVrm = () => writeFileSync(join(root, 'a.vrm'), Buffer.concat([Buffer.from('glTF'), Buffer.alloc(8)]));

  it('gives the 3D body, or the drawn one', () => {
    putVrm();
    const log = vi.fn();
    expect(readBody({ contentRoot: root, body: 'vrm', vrmPath: 'a.vrm', available: true, log })).toMatchObject({ ok: true, kind: 'vrm' });
    expect(readBody({ contentRoot: root, body: 'live2d', vrmPath: 'a.vrm', available: true, log })).toMatchObject({ ok: true, kind: 'live2d' });
    expect(log).not.toHaveBeenCalled();
  });

  it('shows 3D when this copy has no drawn body', () => {
    putVrm();
    const log = vi.fn();
    expect(readBody({ contentRoot: root, body: 'live2d', vrmPath: 'a.vrm', available: false, log })).toMatchObject({ ok: true, kind: 'vrm' });
    expect(log).toHaveBeenCalledWith('[overlay] the drawn body is not in this copy, showing 3D');
  });

  it('an error says which body it is about, so that the page can advise the other one', () => {
    rmSync(join(root, LIVE2D_DIR, 'Mochi.moc3'));
    expect(readBody({ contentRoot: root, body: 'live2d', vrmPath: 'a.vrm', available: true, log: vi.fn() })).toMatchObject({ ok: false, kind: 'live2d' });
  });

  it('a missing VRM is an error', () => {
    expect(readBody({ contentRoot: root, body: 'vrm', vrmPath: 'no.vrm', available: true, log: vi.fn() })).toMatchObject({ ok: false, kind: 'vrm' });
  });
});
