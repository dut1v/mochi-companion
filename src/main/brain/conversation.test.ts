import { describe, it, expect, vi } from 'vitest';
import { Conversation, MAX_TOOL_ROUNDS, eventMessage } from './conversation';
import { BrainError, ToolsUnsupportedError } from './ollama';
import type { ChatChunk, ChatFn, ChatMessage, ConversationEvent, ToolCall } from '../../shared/types';
import type { ToolResult } from '../tools/registry';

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

describe('Conversation tool rounds', () => {
  const open: ToolCall = { name: 'open_app', args: { name: 'Foo' } };
  const t = (delta: string): ChatChunk => ({ type: 'text', delta });
  const calls = (...c: ToolCall[]): ChatChunk => ({ type: 'tool-calls', calls: c });
  /** A chat that plays one scripted round per call and records what it was given. */
  const scripted = (rounds: ChatChunk[][]) => {
    const seen: { messages: ChatMessage[]; tools: unknown }[] = [];
    const chat: ChatFn = async function* (messages, _signal, opts) {
      seen.push({ messages: structuredClone(messages), tools: opts?.tools });
      for (const c of rounds[seen.length - 1] ?? []) yield c;
    };
    return { chat, seen };
  };
  const registry = (result: ToolResult | (() => Promise<ToolResult>)) => ({
    schemas: () => [{ name: 'open_app', description: 'd', parameters: {} }],
    call: vi.fn(async () => (typeof result === 'function' ? result() : result)),
  });
  const ok: ToolResult = { ok: true, text: 'Opened.', followUp: false };

  it('an action with a reply text takes one round', async () => {
    const { chat, seen } = scripted([[t('[annoyed] Fine, opening it.'), calls(open)]]);
    const tools = registry(ok);
    const c = new Conversation({ chat, systemPrompt: () => 'SYS', tools });
    const events = await collect(c.send('open foo'));
    expect(seen).toHaveLength(1);
    expect(events).toEqual([
      { type: 'emotion', emotion: 'annoyed' },
      { type: 'text', delta: 'Fine, opening it.' },
      { type: 'done', text: 'Fine, opening it.' },
    ]);
    expect(tools.call).toHaveBeenCalledTimes(1);
  });

  it('a failed action asks the model again and does not claim success', async () => {
    const { chat, seen } = scripted([
      [t('[annoyed] Fine, opening it.'), calls(open)],
      [t("[sad] I can't find Foo.")],
    ]);
    const tools = registry({ ok: false, text: 'No app called Foo.', followUp: true });
    const c = new Conversation({ chat, systemPrompt: () => 'SYS', tools });
    const events = await collect(c.send('open foo'));
    expect(seen).toHaveLength(2);
    const second = seen[1].messages;
    expect(second.at(-2)).toEqual({ role: 'assistant', content: '[annoyed] Fine, opening it.', toolCalls: [open] });
    expect(second.at(-1)).toEqual({ role: 'tool', toolName: 'open_app', content: 'No app called Foo.' });
    expect(events).toContainEqual({ type: 'text', delta: ' ' });
    expect(events.at(-1)).toEqual({ type: 'done', text: "Fine, opening it. I can't find Foo." });
    expect(c.history.at(-1)).toEqual({ role: 'assistant', content: "[sad] Fine, opening it. I can't find Foo." });
  });

  it('an empty first round always asks again', async () => {
    const { chat, seen } = scripted([[calls(open)], [t('[happy] Done!')]]);
    const c = new Conversation({ chat, systemPrompt: () => 'SYS', tools: registry(ok) });
    const events = await collect(c.send('open foo'));
    expect(seen).toHaveLength(2);
    expect(seen[1].messages.at(-2)).toEqual({ role: 'assistant', content: '', toolCalls: [open] });
    expect(events.at(-1)).toEqual({ type: 'done', text: 'Done!' });
    expect(events.filter((e) => e.type === 'text')).toEqual([{ type: 'text', delta: 'Done!' }]);
  });

  it('an untagged later round keeps the emotion of the earlier round', async () => {
    const { chat } = scripted([
      [t('[annoyed] Hmph, looking.'), calls(open)],
      [t('Not there.')],
    ]);
    const tools = registry({ ok: false, text: 'No.', followUp: true });
    const c = new Conversation({ chat, systemPrompt: () => 'SYS', tools });
    const events = await collect(c.send('open foo'));
    expect(events.filter((e) => e.type === 'emotion')).toEqual([{ type: 'emotion', emotion: 'annoyed' }]);
    expect(c.history.at(-1)).toEqual({ role: 'assistant', content: '[annoyed] Hmph, looking. Not there.' });
  });

  it('a tagged later round changes the emotion', async () => {
    const { chat } = scripted([[t('[annoyed] Looking.'), calls(open)], [t('[sad] Nope.')]]);
    const c = new Conversation({
      chat,
      systemPrompt: () => 'SYS',
      tools: registry({ ok: false, text: 'No.', followUp: true }),
    });
    const events = await collect(c.send('x'));
    expect(events.filter((e) => e.type === 'emotion')).toEqual([
      { type: 'emotion', emotion: 'annoyed' },
      { type: 'emotion', emotion: 'sad' },
    ]);
    expect(c.history.at(-1)?.content).toBe('[sad] Looking. Nope.');
  });

  it('an image result is sent as a user message with images, never kept in history', async () => {
    const { chat, seen } = scripted([[calls({ name: 'look_at_screen', args: { question: 'q' } })], [t('[happy] A cat!')]]);
    const tools = registry({ ok: true, text: 'Screenshot taken.', image: 'BASE64', followUp: true });
    const onExchange = vi.fn();
    const c = new Conversation({ chat, systemPrompt: () => 'SYS', tools, onExchange });
    await collect(c.send('look'));
    expect(seen[1].messages.at(-1)).toEqual({
      role: 'user',
      content: '[The screenshot you asked for. Answer the question about it.]',
      images: ['BASE64'],
    });
    expect(JSON.stringify(c.history)).not.toContain('BASE64');
    expect(c.history.map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it('after MAX_TOOL_ROUNDS the model is called without tools', async () => {
    const round = [t('[neutral] Hm.'), calls(open)];
    const { chat, seen } = scripted([round, round, [t('[sad] Giving up.'), calls(open)]]);
    const tools = registry({ ok: false, text: 'No.', followUp: true });
    const c = new Conversation({ chat, systemPrompt: () => 'SYS', tools });
    const events = await collect(c.send('x'));
    expect(MAX_TOOL_ROUNDS).toBe(2);
    expect(seen).toHaveLength(3);
    expect(seen[0].tools).toBeDefined();
    expect(seen[1].tools).toBeDefined();
    expect(seen[2].tools).toBeUndefined();
    expect(tools.call).toHaveBeenCalledTimes(2);
    expect(events.at(-1)?.type).toBe('done');
  });

  it('history keeps only the user text and the visible reply', async () => {
    const { chat } = scripted([[t('[annoyed] Fine.'), calls(open)], [t('[sad] No Foo.')]]);
    const onExchange = vi.fn();
    const c = new Conversation({
      chat,
      systemPrompt: () => 'SYS',
      tools: registry({ ok: false, text: 'No.', followUp: true }),
      onExchange,
    });
    await collect(c.send('open foo'));
    expect(c.history).toEqual([
      { role: 'user', content: 'open foo' },
      { role: 'assistant', content: '[sad] Fine. No Foo.' },
    ]);
    expect(onExchange).toHaveBeenCalledWith('open foo', '[sad] Fine. No Foo.');
  });

  it('react() never offers tools and does not call onExchange', async () => {
    const { chat, seen } = scripted([[t('[happy] Hi.'), calls(open)]]);
    const tools = registry(ok);
    const onExchange = vi.fn();
    const c = new Conversation({ chat, systemPrompt: () => 'SYS', tools, onExchange });
    await collect(c.react('something'));
    expect(seen[0].tools).toBeUndefined();
    expect(tools.call).not.toHaveBeenCalled();
    expect(onExchange).not.toHaveBeenCalled();
  });

  it('tool calls without a tools option are ignored', async () => {
    const { chat, seen } = scripted([[t('[happy] Hi.'), calls(open)]]);
    const c = new Conversation({ chat, systemPrompt: () => 'SYS' });
    const events = await collect(c.send('hi'));
    expect(seen).toHaveLength(1);
    expect(events.at(-1)).toEqual({ type: 'done', text: 'Hi.' });
  });

  it('a model without tool support is retried without tools', async () => {
    const seen: unknown[] = [];
    const chat: ChatFn = async function* (_m, _s, opts) {
      seen.push(opts?.tools);
      if (opts?.tools) throw new ToolsUnsupportedError('no tools');
      yield t('[happy] Hi.');
    };
    const log = vi.fn();
    const c = new Conversation({ chat, systemPrompt: () => 'SYS', tools: registry(ok), log });
    const events = await collect(c.send('hi'));
    expect(seen).toHaveLength(2);
    expect(seen[1]).toBeUndefined();
    expect(log).toHaveBeenCalledWith('[brain] model refused tools, answering without them');
    expect(events.at(-1)).toEqual({ type: 'done', text: 'Hi.' });
  });

  it('cancel during a tool stops the turn', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    let ctxSignal: AbortSignal | undefined;
    const tools = {
      schemas: () => [],
      call: vi.fn(async (_c: ToolCall, ctx: { signal: AbortSignal }) => {
        ctxSignal = ctx.signal;
        await gate;
        return { ok: false, text: 'late', followUp: true } as ToolResult;
      }),
    };
    const { chat, seen } = scripted([[t('[happy] On it.'), calls(open)], [t('never')]]);
    const c = new Conversation({ chat, systemPrompt: () => 'SYS', tools });
    const events: ConversationEvent[] = [];
    const run = (async () => {
      for await (const e of c.send('x')) events.push(e);
    })();
    await vi.waitFor(() => expect(tools.call).toHaveBeenCalled());
    c.cancel();
    release();
    await run;
    expect(ctxSignal?.aborted).toBe(true);
    expect(seen).toHaveLength(1);
    expect(events.some((e) => e.type === 'done' || e.type === 'error')).toBe(false);
  });

  it('a throwing onExchange still finishes the turn and logs one safe line', async () => {
    const { chat } = scripted([[t('[happy] Secret reply.')]]);
    const log = vi.fn();
    const onExchange = vi.fn(() => {
      throw new Error('disk full');
    });
    const c = new Conversation({ chat, systemPrompt: () => 'SYS', onExchange, log });
    const events = await collect(c.send('secret question'));
    expect(events.at(-1)).toEqual({ type: 'done', text: 'Secret reply.' });
    expect(c.history).toHaveLength(2);
    expect(log).toHaveBeenCalledTimes(1);
    const line = log.mock.calls[0][0] as string;
    expect(line.startsWith('[memory] saving the exchange failed:')).toBe(true);
    expect(line).not.toContain('secret question');
    expect(line).not.toContain('Secret reply');
  });

  it('initialHistory is loaded and trimmed', () => {
    const initial: ChatMessage[] = [
      { role: 'user', content: 'a' },
      { role: 'assistant', content: '[neutral] b' },
      { role: 'user', content: 'c' },
      { role: 'assistant', content: '[neutral] d' },
    ];
    const c = new Conversation({ chat: chatOf([]), systemPrompt: () => 'SYS', maxHistory: 3, initialHistory: initial });
    expect(c.history).toEqual(initial.slice(2));
  });
});
