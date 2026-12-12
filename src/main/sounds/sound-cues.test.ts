import { describe, it, expect } from 'vitest';
import { SoundCues } from './sound-cues';
import { SoundPicker } from './sound-picker';
import { SOUND_FOLDERS, type SoundClip, type SoundFolder, type SoundLibrary } from './sound-library';

const clip = (name: string): SoundClip => ({ name, data: new Uint8Array([1]), mouth: true });

function setup(over: { muted?: boolean } = {}) {
  const library: SoundLibrary = new Map(SOUND_FOLDERS.map((f) => [f, [] as SoundClip[]]));
  library.set('annoyed', [clip('hmph.wav')]);
  library.set('nya', [clip('meow.wav')]);
  const ctrl = new AbortController();
  const calls: string[] = [];
  const cues = new SoundCues({
    picker: new SoundPicker(library, () => 0),
    canPlay: () => !over.muted,
    signal: ctrl.signal,
    onAudio: (seq: number, c: SoundClip, cue: SoundFolder) => calls.push(`audio ${seq} ${c.name} ${cue}`),
    onEnd: (count: number) => calls.push(`end ${count}`),
  });
  return { cues, ctrl, calls };
}

describe('SoundCues', () => {
  it('emotion sound first, then exactly one meow, then end', () => {
    const { cues, calls } = setup();
    cues.emotion('annoyed');
    cues.push('Hmph. Nya');
    cues.push('a~ nya!');
    cues.end();
    expect(calls).toEqual(['audio 0 hmph.wav annoyed', 'audio 1 meow.wav nya', 'end 2']);
  });
  it('nya split across deltas', () => {
    const { cues, calls } = setup();
    cues.push('ny');
    cues.push('a~ ok');
    expect(calls).toEqual(['audio 0 meow.wav nya']);
  });
  it('nyah split across deltas meows once', () => {
    const { cues, calls } = setup();
    cues.push('ny');
    cues.push('ah~ ok');
    cues.end();
    expect(calls).toEqual(['audio 0 meow.wav nya', 'end 1']);
  });
  it('a nya at the very end plays at end(), before the end event', () => {
    const { cues, calls } = setup();
    cues.push('Okay nya');
    expect(calls).toEqual([]);
    cues.end();
    expect(calls).toEqual(['audio 0 meow.wav nya', 'end 1']);
  });
  it('a word still being written is not a nya', () => {
    const { cues, calls } = setup();
    cues.push('nya');
    cues.push('rlathotep.');
    cues.end();
    expect(calls).toEqual(['end 0']);
  });
  it('only the first emotion counts', () => {
    const { cues, calls } = setup();
    cues.emotion('annoyed');
    cues.emotion('annoyed');
    expect(calls).toHaveLength(1);
  });
  it('muted: nothing plays, end reports 0', () => {
    const { cues, calls } = setup({ muted: true });
    cues.emotion('annoyed');
    cues.push('nya!');
    cues.end();
    expect(calls).toEqual(['end 0']);
  });
  it('aborted: no audio and no end', () => {
    const { cues, ctrl, calls } = setup();
    ctrl.abort();
    cues.emotion('annoyed');
    cues.push('nya!');
    cues.end();
    expect(calls).toEqual([]);
  });
});
