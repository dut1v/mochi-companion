import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_SOUND_BYTES, SOUND_FOLDERS, loadSoundLibrary } from './sound-library';

let dir: string;

function put(folder: string, name: string, bytes: number | string = 'x'): void {
  mkdirSync(join(dir, folder), { recursive: true });
  writeFileSync(join(dir, folder, name), typeof bytes === 'number' ? Buffer.alloc(bytes, 1) : bytes);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'neko-sounds-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('loadSoundLibrary', () => {
  it('loads every folder, clips sorted by name; missing folders are empty', () => {
    put('happy', 'b.wav', 'bbb');
    put('happy', 'a.ogg', 'aaaa');
    put('nya', 'MEOW.MP3');
    const lib = loadSoundLibrary(dir);
    expect([...lib.keys()]).toEqual([...SOUND_FOLDERS]);
    expect(lib.get('happy')!.map((c) => c.name)).toEqual(['a.ogg', 'b.wav']);
    expect(lib.get('nya')!.map((c) => c.name)).toEqual(['MEOW.MP3']);
    expect(lib.get('sad')).toEqual([]);
    expect(lib.get('happy')![0].data).toEqual(new Uint8Array(readFileSync(join(dir, 'happy', 'a.ogg'))));
  });

  it('skips other files and files over MAX_SOUND_BYTES, logging the big one', () => {
    put('sad', 'notes.txt');
    put('sad', '.gitkeep', '');
    put('sad', 'huge.wav', MAX_SOUND_BYTES + 1);
    put('sad', 'ok.wav');
    const logs: string[] = [];
    expect(loadSoundLibrary(dir, (l) => logs.push(l)).get('sad')!.map((c) => c.name)).toEqual(['ok.wav']);
    expect(logs.some((l) => l.includes('huge.wav'))).toBe(true);
  });

  it('a missing root gives empty folders and does not throw', () => {
    expect([...loadSoundLibrary(join(dir, 'nope')).values()].every((c) => c.length === 0)).toBe(true);
  });

  it('purr clips keep the mouth closed', () => {
    put('happy', 'cat-Purr.wav');
    put('happy', 'cat-meow.wav');
    const lib = loadSoundLibrary(dir);
    expect(lib.get('happy')!.map((c) => [c.name, c.mouth])).toEqual([
      ['cat-Purr.wav', false],
      ['cat-meow.wav', true],
    ]);
  });
});
