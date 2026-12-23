import { describe, it, expect, vi } from 'vitest';
import { FIRST_REPLY_TIMEOUT_MS, TURN_STALL_MS, TurnRunner, type TurnRunnerDeps } from './turns';
import { WORDS } from '../personality';
import { createNotices } from '../personality/notices';
import type { ConversationEvent, ReplyEvent } from '../../shared/types';
import { SoundPicker } from '../sounds/sound-picker';
import { SOUND_FOLDERS, type SoundClip, type SoundFolder, type SoundLibrary } from '../sounds/sound-library';

const say = createNotices(() => WORDS.tsundere);
const DIDNT_CATCH = say.didntCatch().text;
const SLOW_BRAIN = say.slowBrain().text;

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

function setup(over: { sounds?: SoundPicker; events?: ConversationEvent[]; muted?: boolean; ttsReady?: boolean; tts?: TurnRunnerDeps['voice']['tts']; stt?: TurnRunnerDeps['voice']['stt']; gen?: () => AsyncGenerator<ConversationEvent>; reactGen?: () => AsyncGenerator<ConversationEvent>; now?: () => number } = {}) {
  const out: ReplyEvent[] = [];
  const send = vi.fn((_t: string) => (over.gen ? over.gen() : (async function* () { for (const e of over.events ?? reply('Hello there. Nice day.')) yield e; })()));
  const react = vi.fn((_n: string) => (over.reactGen ? over.reactGen() : (async function* () { for (const e of over.events ?? reply('Hello there. Nice day.')) yield e; })()));
  const remember = vi.fn();
  const cancel = vi.fn();
  const timers: { ms: number; cb: () => void; cancelled: boolean }[] = [];
  const setTimer = (ms: number, cb: () => void) => {
    const t = { ms, cb, cancelled: false };
    timers.push(t);
    return () => { t.cancelled = true; };
  };
  const tts = over.tts ?? vi.fn(async (_t: string, _s: AbortSignal) => new Uint8Array([1]));
  const stt = over.stt ?? vi.fn(async () => ({ text: 'x', language: 'en', ms: 1 }));
  const logs: string[] = [];
  const runner = new TurnRunner({
    conversation: { send, react, remember, cancel },
    voice: { ttsReady: over.ttsReady ?? true, tts, stt },
    notices: say,
    isMuted: () => over.muted ?? false,
    emit: (e) => out.push(e),
    sounds: over.sounds,
    log: (l) => logs.push(l),
    now: over.now,
    setTimer
  });
  return { runner, out, send, react, remember, cancel, tts, stt, logs, timers };
}
const hang = async function* (): AsyncGenerator<ConversationEvent> {
  await new Promise<never>(() => {});
};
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
    expect(logs.some((l) => /^\[voice\] tts #0 \d+ ms: 12 chars$/.test(l))).toBe(true);
    expect(logs.some((l) => l.includes('Hello there'))).toBe(false);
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
  it('voice turn sends the transcript to the conversation and logs without the words', async () => {
    const { runner, send, out, logs } = setup({ stt: async () => ({ text: 'привет', language: 'ru', ms: 5 }) });
    expect(runner.start({ audio: new Uint8Array([1]) })).toBe(1);
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(send).toHaveBeenCalledWith('привет');
    expect(logs).toContain('[voice] heard (ru, 5 ms, 6 chars)');
    expect(logs.join('\n')).not.toContain('привет');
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
  it('an event turn starts with a start event', async () => {
    const { runner, out, react } = setup();
    const id = runner.startEvent({ note: 'n' });
    expect(id).toBe(1);
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(react).toHaveBeenCalledWith('n');
    expect(out[0]).toMatchObject({ type: 'start' });
    // Audio may land between events (instant fake TTS); only the reply events' order is the point.
    expect(out.map((e) => e.type).filter((t) => t !== 'audio').slice(0, 4)).toEqual(['start', 'emotion', 'text', 'done']);
    expect(last(out)).toMatchObject({ type: 'speech-end', count: 2 });
    expect(out.every((e) => e.requestId === id)).toBe(true);
  });
  it('a greeting is marked on its start event only', async () => {
    const { runner, out } = setup();
    runner.startEvent({ note: 'n', line: { emotion: 'happy', text: 'Hi.' }, greet: true });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(out[0]).toEqual({ type: 'start', greet: true, requestId: 1 });
    runner.startEvent({ note: 'n' });
    await vi.waitFor(() => expect(last(out)).toMatchObject({ type: 'speech-end', requestId: 2 }));
    expect(out.find((e) => e.requestId === 2)).toEqual({ type: 'start', requestId: 2 });
  });
  it('a canned event line skips the model', async () => {
    const { runner, out, react, send, remember } = setup();
    const line = { emotion: 'happy' as const, text: 'Hi.' };
    runner.startEvent({ note: 'n', line });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(react).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(remember).toHaveBeenCalledWith('n', line);
    const types = out.filter((e) => e.type !== 'audio').map((e) => e.type);
    expect(types).toEqual(['start', 'emotion', 'text', 'done', 'speech-end']);
    expect(out[1]).toMatchObject({ type: 'emotion', emotion: 'happy' });
    expect(out[2]).toMatchObject({ type: 'text', delta: 'Hi.' });
    expect(out.find((e) => e.type === 'done')).toMatchObject({ text: 'Hi.' });
  });
  it('an event turn never interrupts a running turn', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const { runner, out, react, cancel } = setup({
      gen: async function* () {
        await gate;
        yield* reply('Mine.');
      }
    });
    expect(runner.start({ text: 'a' })).toBe(1);
    expect(runner.busy).toBe(true);
    cancel.mockClear();
    expect(runner.startEvent({ note: 'n' })).toBe(0);
    expect(react).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
    release();
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(out.every((e) => e.requestId === 1)).toBe(true);
    expect(out.find((e) => e.type === 'done')).toMatchObject({ text: 'Mine.' });
  });
  it('a blank event note without a line starts nothing', async () => {
    const { runner, out, react } = setup();
    expect(runner.startEvent({ note: '  ' })).toBe(0);
    await settle();
    expect(react).not.toHaveBeenCalled();
    expect(out).toEqual([]);
    expect(runner.busy).toBe(false);
  });
  it('a synchronous throw from react still ends an event turn quietly', async () => {
    const { runner, out, logs, timers } = setup({
      reactGen: () => {
        throw new Error('sync');
      }
    });
    runner.startEvent({ note: 'n' });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(out.map((e) => e.type)).toEqual(['start', 'done', 'speech-end']);
    expect(logs).toContain('[turn] event line failed: sync');
    expect(timers.every((t) => t.cancelled)).toBe(true);
  });
  it('busy lasts until speech-end and interrupt/start abort the speech tail after done', async () => {
    for (const abort of ['interrupt', 'start'] as const) {
      const ttsCalls: string[] = [];
      // Every synthesis parks on a gate the test opens by hand: no timers, no margins.
      const gates: (() => void)[] = [];
      const releaseAll = (): void => {
        for (const g of gates.splice(0)) g();
      };
      const { runner, out } = setup({
        events: reply('One. Two. Three.'),
        tts: async (t: string, s: AbortSignal) => {
          ttsCalls.push(t);
          await new Promise<void>((r) => gates.push(r));
          if (s.aborted) throw new Error('aborted');
          return new Uint8Array([1]);
        }
      });
      const flush = async (): Promise<void> => {
        for (let i = 0; i < 50; i++) {
          releaseAll();
          await Promise.resolve();
        }
      };
      runner.start({ text: 'hi' });
      await vi.waitFor(() => expect(out.some((e) => e.type === 'done')).toBe(true));
      await vi.waitFor(() => expect(gates.length).toBeGreaterThan(0));
      // done is out, speech is still parked on its gate: the turn is busy
      expect(runner.busy).toBe(true);
      expect(out.some((e) => e.type === 'speech-end')).toBe(false);
      const before = out.length;
      if (abort === 'interrupt') runner.interrupt();
      else runner.start({ text: 'again' });
      if (abort === 'start') {
        await vi.waitFor(() => {
          releaseAll();
          expect(out.some((e) => e.type === 'speech-end' && e.requestId === 2)).toBe(true);
        });
      }
      await flush();
      // The old turn's remaining sentences are never synthesized or delivered.
      expect(ttsCalls.filter((t) => t === 'Three.').length).toBe(abort === 'interrupt' ? 0 : 1);
      expect(out.slice(before).some((e) => e.requestId === 1)).toBe(false);
      if (abort === 'interrupt') {
        expect(out.length).toBe(before);
        expect(runner.busy).toBe(false);
      }
    }
  });
  it('busy stays true until speech-end, then startEvent works again', async () => {
    const { runner, out } = setup();
    runner.start({ text: 'hi' });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(runner.busy).toBe(false);
    expect(runner.startEvent({ note: 'n' })).toBe(2);
  });
  it('a user turn aborts an event turn and cancels the conversation first', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const order: string[] = [];
    const { runner, out, send, cancel } = setup({
      reactGen: async function* () {
        await gate;
        yield* reply('Late event.');
      }
    });
    cancel.mockImplementation(() => order.push('cancel'));
    send.mockImplementation((t: string) => {
      order.push(`send ${t}`);
      return (async function* () { yield* reply('Fresh.'); })();
    });
    expect(runner.startEvent({ note: 'n' })).toBe(1);
    expect(runner.start({ text: 'hi' })).toBe(2);
    release();
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    await settle();
    expect(order.slice(0, 2)).toEqual(['cancel', 'send hi']);
    expect(out.filter((e) => e.requestId === 1).map((e) => e.type)).toEqual(['start']);
  });
  it('a voice turn cancels the previous stream before speech recognition', async () => {
    const order: string[] = [];
    const { runner, cancel, stt } = setup({
      stt: vi.fn(async () => {
        order.push('stt');
        return { text: 'x', language: 'en', ms: 1 };
      }),
      gen: hang
    });
    cancel.mockImplementation(() => order.push('cancel'));
    runner.start({ text: 'a' });
    order.length = 0;
    runner.start({ audio: new Uint8Array([1]) });
    await vi.waitFor(() => expect(stt).toHaveBeenCalled());
    expect(order).toEqual(['cancel', 'stt']);
  });
  it('busy and lastUserTurnAt', async () => {
    const { runner, out } = setup({ now: () => 1234 });
    expect(runner.busy).toBe(false);
    expect(runner.lastUserTurnAt).toBe(-Infinity);
    runner.start({ text: 'hi' });
    expect(runner.lastUserTurnAt).toBe(1234);
    expect(runner.busy).toBe(true);
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    await vi.waitFor(() => expect(runner.busy).toBe(false));
    const before = runner.lastUserTurnAt;
    const t = setup({ now: () => 99 });
    t.runner.startEvent({ note: 'n' });
    expect(t.runner.lastUserTurnAt).toBe(-Infinity);
    expect(before).toBe(1234);
  });
  it('cut ends the turn and tells the bubble, which would wait for the rest of the reply otherwise', async () => {
    let release = (): void => {};
    const held = new Promise<void>((r) => (release = r));
    const { runner, out } = setup({
      gen: async function* () {
        yield { type: 'text', delta: 'Half a sen' };
        await held;
        yield { type: 'text', delta: 'tence.' };
        yield { type: 'done', text: 'Half a sentence.' };
      }
    });
    const id = runner.start({ text: 'hi' });
    await vi.waitFor(() => expect(out.length).toBeGreaterThan(0));
    runner.cut();
    expect(runner.busy).toBe(false);
    release();
    await new Promise((r) => setTimeout(r, 10));
    expect(out.at(-1)).toEqual({ type: 'cut', requestId: id });
  });

  it('cut with nothing to end says nothing', () => {
    const { runner, out } = setup({});
    runner.cut();
    expect(out).toEqual([]);
  });

  it('interrupt frees busy', () => {
    const { runner } = setup({ gen: hang });
    runner.start({ text: 'a' });
    runner.interrupt();
    expect(runner.busy).toBe(false);
  });
  it('an event turn error is logged, not shown', async () => {
    const { runner, out, logs } = setup({ events: [{ type: 'error', message: 'bad' }] });
    runner.startEvent({ note: 'n' });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(out.map((e) => e.type)).toEqual(['start', 'done', 'speech-end']);
    expect(out[1]).toMatchObject({ type: 'done', text: '' });
    expect(logs).toContain('[turn] event line failed: bad');
  });
  it('an event turn exception is logged, not shown', async () => {
    const { runner, out, logs } = setup({
      reactGen: async function* () {
        throw new Error('kaput');
      }
    });
    runner.startEvent({ note: 'n' });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(out.map((e) => e.type)).toEqual(['start', 'done', 'speech-end']);
    expect(logs).toContain('[turn] event line failed: kaput');
  });
  it('a silent model times out', async () => {
    const { runner, out, cancel, timers } = setup({ gen: hang });
    runner.start({ text: 'hi' });
    await vi.waitFor(() => expect(timers.length).toBe(1));
    expect(timers[0].ms).toBe(FIRST_REPLY_TIMEOUT_MS);
    cancel.mockClear();
    timers[0].cb();
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(out.map((e) => e.type)).toEqual(['error', 'speech-end']);
    expect(out[0]).toMatchObject({ type: 'error', message: SLOW_BRAIN });
    expect(runner.busy).toBe(false);
  });
  it('a silent model on an event turn times out quietly', async () => {
    const { runner, out, cancel, timers, logs } = setup({ reactGen: hang });
    runner.startEvent({ note: 'n' });
    await vi.waitFor(() => expect(timers.length).toBe(1));
    timers[0].cb();
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(cancel).toHaveBeenCalled();
    expect(out.map((e) => e.type)).toEqual(['start', 'done', 'speech-end']);
    expect(logs.some((l) => l.startsWith('[turn] event line failed:'))).toBe(true);
  });
  it('the first event clears the timeout timer', async () => {
    const { runner, out, cancel, timers } = setup();
    runner.start({ text: 'hi' });
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(timers[0].ms).toBe(FIRST_REPLY_TIMEOUT_MS);
    expect(timers.every((t) => t.cancelled)).toBe(true);
    cancel.mockClear();
    timers[0].cb();
    await settle();
    expect(cancel).not.toHaveBeenCalled();
    expect(out.some((e) => e.type === 'error')).toBe(false);
  });
  // A generator that yields `first`, then waits for the test to release each following event.
  const gated = (events: ConversationEvent[], hangAfter = false) => {
    const gates: (() => void)[] = [];
    const gen = async function* (): AsyncGenerator<ConversationEvent> {
      for (const e of events) {
        await new Promise<void>((r) => gates.push(r));
        yield e;
      }
      if (hangAfter) await new Promise<never>(() => {});
    };
    return { gen, release: async () => { await vi.waitFor(() => expect(gates.length).toBeGreaterThan(0)); gates.shift()!(); } };
  };
  it('a reply that stops in the middle ends with an error after 120 s and frees busy', async () => {
    const { gen, release } = gated([{ type: 'emotion', emotion: 'happy' }], true);
    const { runner, out, cancel, timers } = setup({ gen });
    runner.start({ text: 'hi' });
    await release();
    await vi.waitFor(() => expect(timers.length).toBe(2));
    expect(timers[0].cancelled).toBe(true);
    expect(timers[1].ms).toBe(TURN_STALL_MS);
    cancel.mockClear();
    timers[1].cb();
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(out.map((e) => e.type)).toEqual(['emotion', 'error', 'speech-end']);
    expect(out[1]).toMatchObject({ type: 'error', message: SLOW_BRAIN });
    expect(runner.busy).toBe(false);
    expect(timers.every((t) => t.cancelled)).toBe(true);
  });
  it('a slow but steady reply is never cut', async () => {
    const events: ConversationEvent[] = [
      { type: 'emotion', emotion: 'happy' },
      { type: 'text', delta: 'a ' },
      { type: 'text', delta: 'b ' },
      { type: 'text', delta: 'c ' },
      { type: 'text', delta: 'd' },
      { type: 'done', text: 'a b c d' }
    ];
    const { gen, release } = gated(events);
    const { runner, out, cancel, timers } = setup({ gen });
    runner.start({ text: 'hi' });
    cancel.mockClear();
    for (let i = 0; i < events.length; i++) {
      await release();
      await vi.waitFor(() => expect(timers.length).toBe(i + 2));
      // Each wait runs on a fresh timer; the previous one is already cleared (never fires).
      expect(timers[i].cancelled).toBe(true);
    }
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(timers.slice(1).every((t) => t.ms === TURN_STALL_MS)).toBe(true);
    expect(timers.every((t) => t.cancelled)).toBe(true);
    expect(out.some((e) => e.type === 'error')).toBe(false);
    expect(cancel).not.toHaveBeenCalled();
  });
  it('an event turn that stalls only logs', async () => {
    const { gen, release } = gated([{ type: 'emotion', emotion: 'happy' }], true);
    const { runner, out, cancel, timers, logs } = setup({ reactGen: gen });
    runner.startEvent({ note: 'n' });
    await release();
    await vi.waitFor(() => expect(timers.length).toBe(2));
    timers[1].cb();
    await vi.waitFor(() => expect(last(out)?.type).toBe('speech-end'));
    expect(cancel).toHaveBeenCalled();
    expect(out.some((e) => e.type === 'error')).toBe(false);
    expect(logs).toContain('[turn] event line failed: the reply stalled');
    expect(runner.busy).toBe(false);
  });
  it('a stalled turn that was interrupted shows nothing', async () => {
    const { gen, release } = gated([{ type: 'emotion', emotion: 'happy' }], true);
    const { runner, out, timers } = setup({ gen });
    runner.start({ text: 'hi' });
    await release();
    await vi.waitFor(() => expect(timers.length).toBe(2));
    runner.interrupt();
    const before = out.length;
    timers[1].cb();
    await settle();
    expect(out.length).toBe(before);
    expect(timers.every((t) => t.cancelled)).toBe(true);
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
