import { describe, it, expect, vi } from 'vitest';
import { SpeechPipeline, type SpeechPipelineOptions } from './speech-pipeline';

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(over: Partial<SpeechPipelineOptions> = {}) {
  const ac = new AbortController();
  const audio: Array<[number, number]> = [];
  const ends: number[] = [];
  let n = 0;
  const synthesize = vi.fn(async (_t: string) => new Uint8Array([n++]));
  const p = new SpeechPipeline({
    synthesize,
    canSpeak: () => true,
    signal: ac.signal,
    onAudio: (seq, wav) => audio.push([seq, wav[0]]),
    onEnd: (c) => ends.push(c),
    ...over
  });
  return { p, ac, audio, ends, synthesize };
}

describe('SpeechPipeline', () => {
  it('synthesizes sentences in order, one at a time', async () => {
    let active = 0;
    let maxActive = 0;
    const { p, audio, ends } = setup({
      synthesize: async (t) => {
        active++;
        maxActive = Math.max(maxActive, active);
        await flush();
        active--;
        return new Uint8Array([t.length]);
      }
    });
    p.push('One. Two two. Three three three.');
    p.end();
    await vi.waitFor(() => expect(ends).toEqual([3]));
    expect(audio.map((a) => a[0])).toEqual([0, 1, 2]);
    expect(maxActive).toBe(1);
  });
  it('skips sentences with nothing to say', async () => {
    const { p, synthesize, ends } = setup();
    p.push('Привет! Hello there.');
    p.end();
    await vi.waitFor(() => expect(ends).toEqual([1]));
    expect(synthesize).toHaveBeenCalledTimes(1);
  });
  it('skips a failed sentence', async () => {
    const onError = vi.fn();
    let call = 0;
    const { p, audio, ends } = setup({
      synthesize: async () => {
        if (call++ === 1) throw new Error('boom');
        return new Uint8Array([call]);
      },
      onError
    });
    p.push('One. Two. Three.');
    p.end();
    await vi.waitFor(() => expect(ends).toEqual([2]));
    expect(onError).toHaveBeenCalledTimes(1);
    expect(audio.map((a) => a[0])).toEqual([0, 1]);
  });
  it('does not speak when canSpeak is false', async () => {
    const { p, synthesize, ends } = setup({ canSpeak: () => false });
    p.push('One. Two.');
    p.end();
    await vi.waitFor(() => expect(ends).toEqual([0]));
    expect(synthesize).not.toHaveBeenCalled();
  });
  it('stops on abort', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const { p, ac, audio, ends } = setup({
      synthesize: async () => {
        await gate;
        return new Uint8Array([1]);
      }
    });
    p.push('One. Two.');
    p.end();
    await flush();
    ac.abort();
    release();
    await flush();
    await flush();
    expect(audio).toEqual([]);
    expect(ends).toEqual([]);
  });
  it('empty reply ends with zero', async () => {
    const { p, ends } = setup();
    p.end();
    await vi.waitFor(() => expect(ends).toEqual([0]));
  });
});
