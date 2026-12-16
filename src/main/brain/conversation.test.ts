import { describe, it, expect, vi } from 'vitest';
import { Conversation, eventMessage } from './conversation';
import { BrainError } from './ollama';
import type { ChatFn, ChatMessage, ConversationEvent } from '../../shared/types';

const chatOf = (chunks: string[]): ChatFn =>
  async function* () {
    for (const c of chunks) yield { type: 'text', delta: c };
  };
const collect = async <T>(it: AsyncIterable<T>) => {
  const out: T[] = [];
  for await (const e of it) out.push(e);
  return out;
};

describe('Conversation', () => {
  it('streams emotion, text, done and records history', async () => {
    const c = new Conversation({ chat: chatOf(['[happy] Hi', ' there.']), systemPrompt: () => 'SYS' });
    expect(await collect(c.send('hello'))).toEqual([
      { type: 'emotion', emotion: 'happy' },
      { type: 'text', delta: 'Hi' },
      { type: 'text', delta: ' there.' },
      { type: 'done', text: 'Hi there.' },
    ]);
    expect(c.history).toEqual([
      { role: 'user', content: 'hello' },
      { role: 'assistant', content: '[happy] Hi there.' },
    ]);
  });
  it('sends the system prompt first and the user message last', async () => {
    let seen: ChatMessage[] = [];
    const chat: ChatFn = async function* (m) {
      seen = m;
      yield { type: 'text', delta: '[neutral] ok' };
    };
    await collect(new Conversation({ chat, systemPrompt: () => 'SYS' }).send('hello'));
    expect(seen[0]).toEqual({ role: 'system', content: 'SYS' });
    expect(seen.at(-1)).toEqual({ role: 'user', content: 'hello' });
  });
  it('yields an error and leaves history empty when systemPrompt throws', async () => {
    const chat = vi.fn(chatOf(['[neutral] never']));
    const c = new Conversation({
      chat,
      systemPrompt: () => {
        throw new Error('prompt broke');
      },
    });
    const events = await collect(c.send('hello'));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'error' });
    expect(c.history).toEqual([]);
    expect(chat).not.toHaveBeenCalled();
  });
  it('ignores empty input', async () => {
    const chat = vi.fn(chatOf(['x']));
    const c = new Conversation({ chat, systemPrompt: () => 'S' });
    expect(await collect(c.send('   '))).toEqual([]);
    expect(chat).not.toHaveBeenCalled();
    expect(c.history).toEqual([]);
  });
  it('keeps the last 20 messages starting with a user message', async () => {
    const c = new Conversation({ chat: chatOf(['[neutral] ok']), systemPrompt: () => 'S' });
    for (let i = 0; i < 15; i++) await collect(c.send(`m${i}`));
    expect(c.history.length).toBeLessThanOrEqual(20);
    expect(c.history[0].role).toBe('user');
    expect(c.history.at(-2)).toEqual({ role: 'user', content: 'm14' });
  });
  it('aborts the previous reply when a new message arrives', async () => {
    let call = 0;
    const chat: ChatFn = async function* (_m, signal) {
      if (++call === 1) {
        yield { type: 'text', delta: '[happy] one' };
        await new Promise((r) => (signal.aborted ? r(undefined) : signal.addEventListener('abort', r)));
        return;
      }
      yield { type: 'text', delta: '[sad] two' };
    };
    const c = new Conversation({ chat, systemPrompt: () => 'S' });
    const first = c.send('a')[Symbol.asyncIterator]();
    await first.next(); // эмоция первого ответа
    const second = await collect(c.send('b'));
    const rest: ConversationEvent[] = [];
    for (let r = await first.next(); !r.done; r = await first.next()) rest.push(r.value);
    expect(rest.some((e) => e.type === 'done')).toBe(false);
    expect(second.at(-1)).toEqual({ type: 'done', text: 'two' });
    expect(c.history).toEqual([
      { role: 'user', content: 'a' },
      { role: 'user', content: 'b' },
      { role: 'assistant', content: '[sad] two' },
    ]);
  });
  it('aborts the chat signal when the consumer stops iterating early', async () => {
    let sig!: AbortSignal;
    const chat: ChatFn = async function* (_m, signal) {
      sig = signal;
      yield { type: 'text', delta: '[happy] one' };
      yield { type: 'text', delta: ' two' };
    };
    const c = new Conversation({ chat, systemPrompt: () => 'S' });
    for await (const _e of c.send('a')) break;
    expect(sig.aborted).toBe(true);
    expect(c.history).toEqual([{ role: 'user', content: 'a' }]);
  });
  it('reports unreachable Ollama and drops the user message', async () => {
    const chat: ChatFn = async function* () {
      throw new BrainError('unreachable', 'x');
    };
    const c = new Conversation({ chat, systemPrompt: () => 'S' });
    expect(await collect(c.send('hi'))).toEqual([
      { type: 'error', message: "My brain isn't answering... (Ollama isn't running. Start it and try again.)" },
    ]);
    expect(c.history).toEqual([]);
  });
  it('reports a missing model', async () => {
    const chat: ChatFn = async function* () {
      throw new BrainError('model-missing', 'x');
    };
    const [e] = await collect(new Conversation({ chat, systemPrompt: () => 'S' }).send('hi'));
    expect(e).toEqual({ type: 'error', message: expect.stringContaining("isn't downloaded") });
  });
});

describe('Conversation event turns', () => {
  it('react sends the event as a marked user message and keeps it in history', async () => {
    let seen: ChatMessage[] = [];
    const chat: ChatFn = async function* (m) {
      seen = m;
      yield { type: 'text', delta: '[annoyed] Steam again?' };
    };
    const c = new Conversation({ chat, systemPrompt: () => 'SYS' });
    const events = await collect(c.react('The user just opened steam.'));
    expect(seen.at(-1)).toEqual({ role: 'user', content: eventMessage('The user just opened steam.') });
    expect(events.at(-1)).toEqual({ type: 'done', text: 'Steam again?' });
    expect(c.history).toEqual([
      { role: 'user', content: eventMessage('The user just opened steam.') },
      { role: 'assistant', content: '[annoyed] Steam again?' },
    ]);
  });
  it('eventMessage wraps the note', () =>
    expect(eventMessage('n')).toBe(
      '[Something happened on the PC; the user did not say this] n React in character in one short sentence.',
    ));
  it('a failed react removes its event message', async () => {
    const chat: ChatFn = async function* () {
      throw new Error('boom');
    };
    const c = new Conversation({ chat, systemPrompt: () => 'SYS' });
    const events = await collect(c.react('note'));
    expect(events).toEqual([{ type: 'error', message: expect.any(String) }]);
    expect(c.history).toEqual([]);
  });
  it('an aborted react drops its event message, an aborted send keeps the user message', async () => {
    for (const kind of ['react', 'send'] as const) {
      let release: () => void = () => {};
      const gate = new Promise<void>((r) => (release = r));
      const chat: ChatFn = async function* () {
        yield { type: 'text', delta: '[happy] Hi' };
        await gate;
        yield { type: 'text', delta: ' there.' };
      };
      const c = new Conversation({ chat, systemPrompt: () => 'SYS' });
      const events: ConversationEvent[] = [];
      const run = (async () => {
        for await (const e of kind === 'react' ? c.react('note') : c.send('hello')) events.push(e);
      })();
      await vi.waitFor(() => expect(events.length).toBeGreaterThan(0));
      c.cancel();
      release();
      await run;
      expect(c.history.length).toBe(kind === 'react' ? 0 : 1);
    }
  });
  it('remember stores a canned line without calling the model', () => {
    const chat = vi.fn(chatOf(['[neutral] never']));
    const c = new Conversation({ chat, systemPrompt: () => 'SYS' });
    c.remember('note', { emotion: 'annoyed', text: 'Hmph.' });
    expect(c.history).toEqual([
      { role: 'user', content: eventMessage('note') },
      { role: 'assistant', content: '[annoyed] Hmph.' },
    ]);
    expect(chat).not.toHaveBeenCalled();
  });
});

describe('Conversation.cancel', () => {
  it('cancel stops the running turn', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const chat: ChatFn = async function* () {
      yield { type: 'text', delta: '[happy] Hi' };
      await gate;
      yield { type: 'text', delta: ' there.' };
    };
    const c = new Conversation({ chat, systemPrompt: () => 'SYS' });
    const events: ConversationEvent[] = [];
    const run = (async () => {
      for await (const e of c.send('hello')) events.push(e);
    })();
    await vi.waitFor(() => expect(events.length).toBeGreaterThan(0));
    c.cancel();
    release();
    await run;
    expect(events.some((e) => e.type === 'done')).toBe(false);
    expect(c.history.some((m) => m.role === 'assistant')).toBe(false);
  });
});
