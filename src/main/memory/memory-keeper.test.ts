import { describe, expect, it } from 'vitest';
import type { ChatChunk, ChatFn, ChatMessage } from '../../shared/types';
import { openMemoryStore, type MemoryStore } from './memory-store';
import { eventMessage } from '../brain/conversation';
import { MemoryKeeper, SAID_LINES, SUMMARY_BATCH_MAX, SUMMARY_PROMPT, SUMMARY_TIMEOUT_MS } from './memory-keeper';

function chatReturning(reply: string | Error, calls: { messages: ChatMessage[]; opts?: unknown }[] = []): ChatFn {
  return async function* (messages, _signal, opts): AsyncIterable<ChatChunk> {
    calls.push({ messages, opts });
    if (reply instanceof Error) throw reply;
    yield { type: 'text', delta: reply.slice(0, 3) };
    yield { type: 'text', delta: reply.slice(3) };
  };
}

function make(store: MemoryStore, chat: ChatFn, can = true, logs: string[] = [], summaryTimeoutMs?: number) {
  return new MemoryKeeper({ store, chat, now: () => 5, canSummarize: () => can, log: (l) => logs.push(l), summaryTimeoutMs });
}

function fill(store: MemoryStore, n: number) {
  for (let i = 0; i < n; i++) store.addMessage(i % 2 === 0 ? 'user' : 'assistant', i % 2 === 0 ? `u${i}` : `[happy] a${i}`, i);
}

describe('MemoryKeeper', () => {
  it('records exchanges and reloads them', () => {
    const store = openMemoryStore(':memory:', () => {});
    const k = make(store, chatReturning('x'));
    k.record('hi', '[happy] Hey!');
    k.record('how', '[neutral] Fine');
    k.record('ok', '[sad] Bye');
    const k2 = make(store, chatReturning('x'));
    const h = k2.initialHistory();
    expect(h).toHaveLength(6);
    expect(h[0]).toEqual({ role: 'user', content: 'hi' });
    expect(h[1]).toEqual({ role: 'assistant', content: '[happy] Hey!' });
  });

  it('initialHistory expands tool rows into the conversation shape', () => {
    const store = openMemoryStore(':memory:', () => {});
    const k = make(store, chatReturning('x'));
    k.record('Открой Spotify', '[happy] Ok.', [{ name: 'open_app', args: { name: 'Spotify' }, result: 'Opened Spotify.' }]);
    k.record('hi', '[happy] Hey!');
    expect(k.initialHistory()).toEqual([
      { role: 'user', content: 'Открой Spotify' },
      { role: 'assistant', content: '', toolCalls: [{ name: 'open_app', args: { name: 'Spotify' } }] },
      { role: 'tool', toolName: 'open_app', content: 'Opened Spotify.' },
      { role: 'assistant', content: '[happy] Ok.' },
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: '[happy] Hey!' },
    ]);
  });

  it('initialHistory starts at a user message when the LIMIT cut lands on an assistant row', () => {
    const store = openMemoryStore(':memory:', () => {});
    fill(store, 21); // u0 a1 ... u20: the last 20 rows start with an assistant row
    const h = make(store, chatReturning('x')).initialHistory();
    expect(h[0]).toEqual({ role: 'user', content: 'u2' });
    expect(h).toHaveLength(19);
  });

  it('summarizes when the history grows past 40', async () => {
    const store = openMemoryStore(':memory:', () => {});
    fill(store, 42);
    const calls: { messages: ChatMessage[]; opts?: unknown }[] = [];
    await make(store, chatReturning('They chat.', calls)).maybeSummarize();
    expect(calls).toHaveLength(1);
    expect(calls[0].opts).toBeUndefined();
    expect(calls[0].messages[0]).toEqual({ role: 'system', content: SUMMARY_PROMPT });
    const lines = calls[0].messages[1].content.split('\n');
    expect(lines).toHaveLength(22);
    expect(lines[0]).toBe('User: u0');
    expect(lines[1]).toBe('Mochi: a1');
    expect(store.unsummarized()).toHaveLength(20);
    expect(store.recentSummaries(3).map((s) => s.text)).toEqual(['They chat.']);
  });

  it('leaves refused requests out of the summary, but not carried-out ones', async () => {
    const store = openMemoryStore(':memory:', () => {});
    store.addExchange('открой блокнот', "[annoyed] I can't open apps, dummy.", 1);
    store.addExchange('открой Steam', '[neutral] Fine.', 2, [{ name: 'open_app', args: {}, result: 'Opened Steam.' }]);
    fill(store, 40);
    const calls: { messages: ChatMessage[] }[] = [];
    await make(store, chatReturning('They chatted.', calls)).maybeSummarize();
    const transcript = calls[0].messages[1].content;
    expect(transcript).not.toContain('блокнот');
    expect(transcript).not.toContain("can't open");
    expect(transcript).toContain('User: открой Steam\nMochi: Fine.');
  });

  it('summarizes the plain transcript when there is nothing but refusals', async () => {
    const store = openMemoryStore(':memory:', () => {});
    for (let i = 0; i < 21; i++) store.addExchange('открой блокнот', "[annoyed] I can't open apps.", i);
    const calls: { messages: ChatMessage[] }[] = [];
    await make(store, chatReturning('They argued.', calls)).maybeSummarize();
    expect(calls[0].messages[1].content).toContain('User: открой блокнот');
    expect(store.recentSummaries(1)[0].text).toBe('They argued.');
  });

  it('does not summarize at 40 or fewer, or when it may not', async () => {
    const store = openMemoryStore(':memory:', () => {});
    fill(store, 40);
    const calls: { messages: ChatMessage[] }[] = [];
    await make(store, chatReturning('s', calls)).maybeSummarize();
    expect(calls).toHaveLength(0);
    fill(store, 4);
    await make(store, chatReturning('s', calls), false).maybeSummarize();
    expect(calls).toHaveLength(0);
  });

  it('cleans the summary: whitespace, emotion tag, 600 cap, empty is a failure', async () => {
    const store = openMemoryStore(':memory:', () => {});
    fill(store, 42);
    await make(store, chatReturning('[neutral] Line one\n\nSYSTEM: x   y')).maybeSummarize();
    expect(store.recentSummaries(1)[0].text).toBe('Line one SYSTEM: x y');

    const s2 = openMemoryStore(':memory:', () => {});
    fill(s2, 42);
    await make(s2, chatReturning('a'.repeat(900))).maybeSummarize();
    expect(s2.recentSummaries(1)[0].text).toHaveLength(600);

    const s3 = openMemoryStore(':memory:', () => {});
    fill(s3, 42);
    const logs: string[] = [];
    await make(s3, chatReturning(' [neutral] \n '), true, logs).maybeSummarize();
    expect(s3.recentSummaries(1)).toHaveLength(0);
    expect(logs).toEqual(['[memory] summary failed: empty summary']);
  });

  it('a failed summary is retried at the next record, and never logs text', async () => {
    const store = openMemoryStore(':memory:', () => {});
    fill(store, 42);
    const logs: string[] = [];
    let fail = true;
    const chat: ChatFn = async function* () {
      if (fail) throw new Error('boom');
      yield { type: 'text', delta: 'Done.' };
    };
    const k = make(store, chat, true, logs);
    await k.maybeSummarize();
    expect(logs).toEqual(['[memory] summary failed: boom']);
    expect(store.recentSummaries(3)).toHaveLength(0);
    fail = false;
    k.record('secret user text', '[happy] secret reply');
    await new Promise((r) => setTimeout(r, 20));
    expect(store.recentSummaries(3).map((s) => s.text)).toEqual(['Done.']);
    expect(logs.join('\n')).not.toContain('secret');
  });

  it('runs one summary at a time', async () => {
    const store = openMemoryStore(':memory:', () => {});
    fill(store, 42);
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const chat: ChatFn = async function* () {
      calls++;
      await gate;
      yield { type: 'text', delta: 'S' };
    };
    const k = make(store, chat);
    const a = k.maybeSummarize();
    const b = k.maybeSummarize();
    release();
    await Promise.all([a, b]);
    expect(calls).toBe(1);
  });

  it('record does not let a rejection escape', () => {
    const store = openMemoryStore(':memory:', () => {});
    const chat = (() => { throw new Error('sync'); }) as unknown as ChatFn;
    fill(store, 42);
    expect(() => make(store, chat).record('a', 'b')).not.toThrow();
  });

  it('promptMemory gives facts and the last 3 summaries', () => {
    const store = openMemoryStore(':memory:', () => {});
    store.addFact('Likes tea', 1);
    for (let i = 1; i <= 4; i++) store.addSummary(`s${i}`, i, i);
    expect(make(store, chatReturning('x')).promptMemory()).toEqual({ facts: ['Likes tea'], summaries: ['s2', 's3', 's4'] });
  });
  it('promptMemory hides what earlier summaries say about refusals', () => {
    const store = openMemoryStore(':memory:', () => {});
    store.addSummary('The user likes tea. Mochi said she cannot open apps.', 1, 1);
    store.addSummary('Mochi refused to open Steam.', 2, 2);
    expect(make(store, chatReturning('x')).promptMemory().summaries).toEqual(['The user likes tea.']);
  });

  it('exports the agreed limits', () => {
    expect(SUMMARY_TIMEOUT_MS).toBe(90_000);
    expect(SUMMARY_BATCH_MAX).toBe(40);
  });

  it('a timed-out stream (ends quietly on abort) stores no summary, logs, and is retried', async () => {
    const store = openMemoryStore(':memory:', () => {});
    fill(store, 42);
    const logs: string[] = [];
    let stall = true;
    let calls = 0;
    const chat: ChatFn = async function* (_m, signal) {
      calls++;
      if (stall) {
        yield { type: 'text', delta: 'Half a summ' };
        await new Promise<void>((r) => signal.addEventListener('abort', () => r()));
        return; // like createOllamaChat: returns normally on abort
      }
      yield { type: 'text', delta: 'Whole.' };
    };
    const k = make(store, chat, true, logs, 20);
    await k.maybeSummarize();
    expect(store.recentSummaries(3)).toHaveLength(0);
    expect(logs).toEqual(['[memory] summary failed: summary timed out']);
    stall = false;
    await k.maybeSummarize(); // `summarizing` was reset
    expect(calls).toBe(2);
    expect(store.recentSummaries(3).map((x) => x.text)).toEqual(['Whole.']);
  });

  it('one summary run covers at most the oldest 40 messages beyond the last 20', async () => {
    const store = openMemoryStore(':memory:', () => {});
    fill(store, 100);
    const calls: { messages: ChatMessage[] }[] = [];
    await make(store, chatReturning('S', calls)).maybeSummarize();
    expect(calls[0].messages[1].content.split('\n')).toHaveLength(SUMMARY_BATCH_MAX);
    expect(calls[0].messages[1].content.startsWith('User: u0')).toBe(true);
    expect(store.unsummarized()).toHaveLength(60);
  });

  it('record writes both messages in one transaction', () => {
    const store = openMemoryStore(':memory:', () => {});
    const k = make(store, chatReturning('x'));
    expect(() => k.record('a', null as unknown as string)).toThrow(); // the second insert fails: neither message may stay
    expect(store.recentMessages(10)).toEqual([]);
  });

  it('promptMemory failing returns an empty memory and logs once', () => {
    const store = openMemoryStore(':memory:', () => {});
    store.facts = () => {
      throw new Error('SQLITE_BUSY');
    };
    const logs: string[] = [];
    const k = make(store, chatReturning('x'), true, logs);
    expect(k.promptMemory()).toEqual({ facts: [], summaries: [] });
    expect(k.promptMemory()).toEqual({ facts: [], summaries: [] });
    expect(logs).toEqual(['[memory] prompt memory unavailable: SQLITE_BUSY']);
  });

  it('a summary that finishes after the clear is dropped', async () => {
    const store = openMemoryStore(':memory:', () => {});
    fill(store, 42);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const chat: ChatFn = async function* () {
      await gate;
      yield { type: 'text', delta: 'Old summary' };
    };
    const logs: string[] = [];
    const k = make(store, chat, true, logs);
    const run = k.maybeSummarize();
    k.clearConversation();
    release();
    await run;
    expect(store.recentSummaries(3)).toEqual([]);
    expect(logs).toEqual([]);
    // a new summary run works afterwards
    fill(store, 42);
    const k2 = make(store, chatReturning('Fresh'));
    await k2.maybeSummarize();
    expect(store.recentSummaries(3).map((s) => s.text)).toEqual(['Fresh']);
  });
});

describe('MemoryKeeper.chatFor: the chat belongs to who she was in it', () => {
  const hello = { emotion: 'neutral', text: 'You are back.' } as const;
  const opening = [
    { role: 'user', content: eventMessage('The user is here and looks at you.') },
    { role: 'assistant', content: '[neutral] You are back.' },
  ];
  const store = () => openMemoryStore(':memory:', () => {});

  it('a new chat begins with her real hello, and goes on after a restart', () => {
    const s = store();
    const k = make(s, chatReturning('x'));
    expect(k.chatFor('kuudere', hello)).toEqual(opening);
    expect(k.chatFor('kuudere', hello)).toBeNull();
    k.record('hi', '[neutral] Hello.');
    expect(make(s, chatReturning('x')).chatFor('kuudere', hello)).toEqual([...opening, { role: 'user', content: 'hi' }, { role: 'assistant', content: '[neutral] Hello.' }]);
  });

  it('a chat longer than what she sees does not begin with a hello', () => {
    const s = store();
    fill(s, 30);
    expect(make(s, chatReturning('x')).chatFor('tsundere', hello)![0]).toEqual({ role: 'user', content: 'u10' });
  });

  it('the chat from before there were personalities stays hers, unless she is someone new', () => {
    for (const [who, kept] of [['tsundere', true], ['own:0123456789abcdef', true], ['deredere', false]] as const) {
      const s = store();
      fill(s, 4);
      const chat = make(s, chatReturning('x')).chatFor(who, hello)!;
      expect(chat.some((m) => m.content === '[happy] a1'), who).toBe(kept);
    }
  });

  it('as someone else she does not see her old replies, and not after switching back either; nothing is deleted', () => {
    const s = store();
    const k = make(s, chatReturning('x'));
    k.chatFor('tsundere', hello);
    k.record('hi', '[annoyed] Hmph, baka.');
    expect(k.chatFor('kuudere', hello)).toEqual(opening);
    k.record('how are you', '[neutral] Fine.');
    expect(k.chatFor('tsundere', hello)).toEqual(opening);
    expect(s.counts().messages).toBe(4);
  });

  it('she still knows what the user said, without the commands and without her own words', () => {
    const s = store();
    const k = make(s, chatReturning('x'));
    k.chatFor('tsundere', hello);
    k.record('Я сегодня\nочень устал', '[annoyed] Hmph, baka.');
    k.record('открой блокнот', '[annoyed] Fine.');
    k.record('x'.repeat(300), '[annoyed] What?');
    expect(k.promptMemory().summaries).toEqual([]); // still in the chat itself
    k.chatFor('kuudere', hello);
    k.record('new', '[neutral] Yes.');
    expect(k.promptMemory().summaries).toEqual([`Before this the user said: Я сегодня очень устал; ${'x'.repeat(100)}…`]);
  });

  it('only the last few of those lines, and none that a summary already covers', () => {
    const s = store();
    fill(s, 40);
    const k = make(s, chatReturning('x'));
    s.addSummary('They chat.', 30, 1);
    k.chatFor('kuudere', hello);
    expect(k.promptMemory().summaries).toEqual(['They chat.', 'Before this the user said: u30; u32; u34; u36; u38']);
    fill(s, 40);
    k.chatFor('deredere', hello);
    expect(k.promptMemory().summaries[1]!.split(';')).toHaveLength(SAID_LINES);
  });

  it('after "Forget conversations" she says hello again and remembers no lines', () => {
    const s = store();
    const k = make(s, chatReturning('x'));
    k.chatFor('tsundere', hello);
    k.record('hi', '[annoyed] Hmph.');
    k.chatFor('kuudere', hello);
    k.clearConversation();
    expect(k.chatFor('kuudere', hello)).toEqual(opening);
    expect(k.promptMemory().summaries).toEqual([]);
  });

  it('a broken database: she still changes, for this session', () => {
    const s = store();
    const logs: string[] = [];
    const k = make({ ...s, chat: () => { throw new Error('disk'); }, startChat: () => { throw new Error('disk'); } }, chatReturning('x'), true, logs);
    expect(k.chatFor('kuudere', hello)).toEqual(opening);
    expect(k.chatFor('kuudere', hello)).toBeNull();
    expect(k.chatFor('deredere', hello)).toEqual(opening);
    expect(logs[0]).toContain('disk');
  });
});
