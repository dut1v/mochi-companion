import { describe, it, expect, vi } from 'vitest';
import { TurnRunner, type TurnRunnerDeps } from './turns';
import { DIDNT_CATCH } from '../../shared/notices';
import type { ConversationEvent, ReplyEvent } from '../../shared/types';
import { SoundPicker } from '../sounds/sound-picker';
import { SOUND_FOLDERS, type SoundClip, type SoundFolder, type SoundLibrary } from '../sounds/sound-library';

const reply = (text: string): ConversationEvent[] => [
  { type: 'emotion', emotion: 'happy' },
  { type: 'text', delta: text },
  { type: 'done', text }
];

const clip = (name: string, mouth = true): SoundClip => ({ name, data: new Uint8Array([1]), mouth });
function soundsPicker(files: Partial<Record<SoundFolder, SoundClip[]>>): SoundPicker {
  const library: SoundLibrary = new Map(SOUND_FOLDERS.map((f) => [f, files[f] ?? []]));
  return new SoundPicker(library, () => 0);
}

function setup(over: { sounds?: SoundPicker; events?: ConversationEvent[]; muted?: boolean; ttsReady?: boolean; tts?: TurnRunnerDeps['voice']['tts']; stt?: TurnRunnerDeps['voice']['stt']; gen?: () => AsyncGenerator<ConversationEvent> } = {}) {
  const out: ReplyEvent[] = [];
  const send = vi.fn((_t: string) => (over.gen ? over.gen() : (async function* () { for (const e of over.events ?? reply('Hello there. Nice day.')) yield e; })()));
  const cancel = vi.fn();
  const tts = over.tts ?? vi.fn(async (_t: string, _s: AbortSignal) => new Uint8Array([1]));
  const stt = over.stt ?? vi.fn(async () => ({ text: 'x', language: 'en', ms: 1 }));
  const logs: string[] = [];
  const runner = new TurnRunner({
    conversation: { send, cancel },
    voice: { ttsReady: over.ttsReady ?? true, tts, stt },
    isMuted: () => over.muted ?? false,
    emit: (e) => out.push(e),
    sounds: over.sounds,
    log: (l) => logs.push(l)
  });
  return { runner, out, send, cancel, tts, stt, logs };
}
const last = <T>(a: T[]) => a[a.length - 1];
const settle = () => new Promise((r) => setTimeout(r, 20));

describe('TurnRunner', () => {
  it('text turn emits reply events, then audio, then speech-end last', async () => {
    const { runner, out } = setup();
    expect(runner.start({ text: 'hi' })).toBe(1);
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(out.every((e) => e.requestId === 1)).toBe(true);
    const audio = out.filter((e) => e.type === 'audio');
    expect(audio.length).toBe(2);
    expect(last(out)).toMatchObject({ type: 'speech-end', count: 2 });
    expect(out.findIndex((e) => e.type === 'done')).toBeLessThan(out.length - 1);
  });
  it('blank text starts nothing', async () => {
    const { runner, out, send } = setup();
    expect(runner.start({ text: '  ' })).toBe(0);
    expect(runner.start({ audio: new Uint8Array(0) })).toBe(0);
    await settle();
    expect(out).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });
  it('a new turn silences the old one', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    let first = true;
    const { runner, out } = setup({
      gen: () => {
        const isFirst = first;
        first = false;
        return (async function* () {
          if (isFirst) {
            await gate;
            yield { type: 'text', delta: 'Late one. ' } as ConversationEvent;
            yield { type: 'done', text: 'Late one. ' } as ConversationEvent;
          } else {
            yield* reply('Fresh.');
          }
        })();
      }
    });
    expect(runner.start({ text: 'a' })).toBe(1);
    expect(runner.start({ text: 'b' })).toBe(2);
    release();
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    await settle();
    expect(out.some((e) => e.requestId === 1)).toBe(false);
    expect(out.filter((e) => e.type === 'speech-end').length).toBe(1);
  });
  it('interrupt aborts the turn', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const { runner, out, cancel } = setup({
      gen: async function* () {
        await gate;
        yield* reply('Hello.');
      }
    });
    runner.start({ text: 'a' });
    runner.interrupt();
    release();
    await settle();
    expect(cancel).toHaveBeenCalled();
    expect(out).toEqual([]);
  });
  it('tts failure still ends the speech', async () => {
    const { runner, out, logs } = setup({ tts: async () => { throw new Error('nope'); } });
    runner.start({ text: 'hi' });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(out.some((e) => e.type === 'done')).toBe(true);
    expect(last(out)).toMatchObject({ type: 'speech-end', count: 0 });
    expect(logs).toContain('[voice] tts failed: nope');
  });
  it('logs each synthesized sentence', async () => {
    const { runner, out, logs } = setup({ events: reply('Hello there.') });
    runner.start({ text: 'hi' });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(logs.some((l) => /^\[voice\] tts #0 \d+ ms: "Hello there\."$/.test(l))).toBe(true);
  });
  it('muted or tts not ready: no audio', async () => {
    for (const o of [{ muted: true }, { ttsReady: false }]) {
      const { runner, out, tts } = setup(o);
      runner.start({ text: 'hi' });
      await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
      expect(last(out)).toMatchObject({ count: 0 });
      expect(out.some((e) => e.type === 'audio')).toBe(false);
      expect(tts).not.toHaveBeenCalled();
    }
  });
  it('conversation error ends with error then speech-end', async () => {
    const { runner, out, logs } = setup({ events: [{ type: 'error', message: 'bad' }] });
    runner.start({ text: 'hi' });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(out.map((e) => e.type)).toEqual(['error', 'speech-end']);
    expect(logs).toContain('[turn] error: bad');
  });
  it('voice turn sends the transcript to the conversation', async () => {
    const { runner, send, out, logs } = setup({ stt: async () => ({ text: 'привет', language: 'ru', ms: 5 }) });
    expect(runner.start({ audio: new Uint8Array([1]) })).toBe(1);
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(send).toHaveBeenCalledWith('привет');
    expect(logs).toContain('[voice] heard (ru, 5 ms): "привет"');
  });
  it('voice turn with nothing heard answers DIDNT_CATCH', async () => {
    const { runner, send, out } = setup({ stt: async () => ({ text: '  ', language: 'en', ms: 1 }) });
    runner.start({ audio: new Uint8Array([1]) });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(send).not.toHaveBeenCalled();
    expect(out[0]).toMatchObject({ type: 'emotion', emotion: 'annoyed' });
    expect(out[1]).toMatchObject({ type: 'text', delta: DIDNT_CATCH });
    expect(out[2]).toMatchObject({ type: 'done', text: DIDNT_CATCH });
    expect(last(out)).toMatchObject({ type: 'speech-end' });
  });
  it('voice turn with failing stt emits an error', async () => {
    const { runner, out } = setup({ stt: async () => { throw new Error('dead'); } });
    runner.start({ audio: new Uint8Array([1]) });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(out[0]).toMatchObject({ type: 'error' });
    expect((out[0] as { message: string }).message).toBe('Something went wrong with my ears... (dead)');
    expect(last(out)).toMatchObject({ count: 0 });
  });
  it('sounds mode: sound right after the emotion, speech-end last, no tts', async () => {
    const { runner, out, tts, logs } = setup({
      sounds: soundsPicker({ annoyed: [clip('hmph.wav')] }),
      events: [
        { type: 'emotion', emotion: 'annoyed' },
        { type: 'text', delta: 'Hmph.' },
        { type: 'done', text: 'Hmph.' }
      ]
    });
    runner.start({ text: 'hi' });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(out.map((e) => e.type)).toEqual(['emotion', 'audio', 'text', 'done', 'speech-end']);
    expect(out[1]).toMatchObject({ seq: 0, mouth: true });
    expect(last(out)).toMatchObject({ count: 1 });
    expect(tts).not.toHaveBeenCalled();
    expect(logs).toContain('[sounds] annoyed: hmph.wav');
  });
  it("sounds mode: didn't-catch turn can hmph", async () => {
    const { runner, out } = setup({
      sounds: soundsPicker({ annoyed: [clip('hmph.wav')] }),
      stt: async () => ({ text: '', language: 'en', ms: 1 })
    });
    runner.start({ audio: new Uint8Array([1]) });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(out.map((e) => e.type)).toEqual(['emotion', 'audio', 'text', 'done', 'speech-end']);
    expect(out[2]).toMatchObject({ type: 'text', delta: DIDNT_CATCH });
  });
  it('sounds mode: a purr is sent with mouth false', async () => {
    const { runner, out } = setup({
      sounds: soundsPicker({ happy: [clip('cat-purr.wav', false)] }),
      events: reply('Hi.')
    });
    runner.start({ text: 'hi' });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(out.find((e) => e.type === 'audio')).toMatchObject({ mouth: false });
  });
  it('interrupt during stt', async () => {
    let sig: AbortSignal | undefined;
    const { runner, out } = setup({
      stt: (_a, s) => {
        sig = s;
        return new Promise(() => {});
      }
    });
    runner.start({ audio: new Uint8Array([1]) });
    runner.interrupt();
    await settle();
    expect(sig?.aborted).toBe(true);
    expect(out).toEqual([]);
  });
});
