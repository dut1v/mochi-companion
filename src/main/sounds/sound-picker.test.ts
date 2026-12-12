import { describe, expect, it } from 'vitest';
import { SOUND_FOLDERS, type SoundClip, type SoundFolder, type SoundLibrary } from './sound-library';
import { SOUND_CHANCE, SoundPicker, hasNya } from './sound-picker';

function seq(...values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

function makeLib(files: Partial<Record<SoundFolder, string[]>>): SoundLibrary {
  const lib: SoundLibrary = new Map();
  for (const f of SOUND_FOLDERS) {
    lib.set(
      f,
      (files[f] ?? []).map((name): SoundClip => ({ name, data: new Uint8Array([1]), mouth: true })),
    );
  }
  return lib;
}

describe('SoundPicker', () => {
  it('chances', () =>
    expect(SOUND_CHANCE).toEqual({ annoyed: 0.5, surprised: 0.5, embarrassed: 0.5, happy: 0.3, sad: 0.3, sleepy: 0.3, neutral: 0.05 }));

  it('rolls the chance before picking', () => {
    const lib = makeLib({ annoyed: ['hmph.wav'], neutral: ['n.wav'] });
    expect(new SoundPicker(lib, seq(0.5)).forEmotion('annoyed')).toBeNull();
    expect(new SoundPicker(lib, seq(0.49, 0)).forEmotion('annoyed')?.name).toBe('hmph.wav');
    expect(new SoundPicker(lib, seq(0.05)).forEmotion('neutral')).toBeNull();
  });

  it('never the same clip twice in a row when the folder has two or more', () => {
    const p = new SoundPicker(makeLib({ happy: ['a.wav', 'b.wav'] }), () => 0);
    expect([p.forEmotion('happy'), p.forEmotion('happy'), p.forEmotion('happy')].map((c) => c?.name)).toEqual(['a.wav', 'b.wav', 'a.wav']);
  });

  it('a single clip may repeat; an empty folder gives null even when the roll passes', () => {
    const p = new SoundPicker(makeLib({ annoyed: ['hmph.wav'] }), () => 0);
    expect([p.forEmotion('annoyed')?.name, p.forEmotion('annoyed')?.name]).toEqual(['hmph.wav', 'hmph.wav']);
    expect(p.forEmotion('sad')).toBeNull();
  });

  it('nya() has no roll', () => {
    expect(new SoundPicker(makeLib({ nya: ['m1.wav'] }), () => 0.99).nya()?.name).toBe('m1.wav');
    expect(new SoundPicker(makeLib({}), () => 0).nya()).toBeNull();
  });
});

describe('hasNya', () => {
  it('matches real nya', () => {
    for (const t of ['Nya!', 'nyaa~', 'nyan', 'Fine... nya.', 'NYAAA', 'nyah', 'nyah~', 'Nyahh!', 'Good job, nyah.']) expect(hasNya(t)).toBe(true);
  });
  it('ignores nya inside other words', () => {
    for (const t of ['Kenya', 'nyanko', 'any', 'banya', '']) expect(hasNya(t)).toBe(false);
  });
});
