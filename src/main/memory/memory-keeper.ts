import type { CannedLine, ChatFn, ChatMessage, ToolRecord } from '../../shared/types';
import { eventMessage } from '../brain/conversation';
import { asksForAction, isRefusedExchange, withoutRefusalSentences } from '../brain/refusals';
import type { MemoryStore, StoredMessage } from './memory-store';

export const HISTORY_LOAD = 20;
export const SUMMARY_TRIGGER = 40;
export const SUMMARIES_IN_PROMPT = 3;
const SUMMARY_MAX = 600;
/** As someone new she is told this many of the last things the user said before, each cut to SAID_MAX. */
export const SAID_LINES = 8;
const SAID_MAX = 100;
/** A summary request that takes longer than this is given up (and retried at the next record). */
export const SUMMARY_TIMEOUT_MS = 90_000;
/** One summary run covers at most this many of the oldest unsummarized messages, so failures do not grow the request. */
export const SUMMARY_BATCH_MAX = 40;

export const SUMMARY_PROMPT =
  'Summarize this chat between the user and Mochi in at most 80 words, in English, third person. Keep facts about the user, plans, promises and ongoing topics. No quotes, no lists.';

const EMOTION_TAG = /^\[[a-z]+\]\s*/i;

/** Summaries go back into the system prompt: one line, no emotion tag, capped. */
function cleanSummary(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().replace(EMOTION_TAG, '').slice(0, SUMMARY_MAX).trim();
}

/** A refusal must not end up in a summary as "Mochi cannot open apps": she would believe it. */
function worthSummarizing(messages: StoredMessage[]): StoredMessage[] {
  const refused = (u?: StoredMessage, a?: StoredMessage): boolean =>
    u?.role === 'user' && a?.role === 'assistant' && isRefusedExchange(u.content, a.content, (a.tools?.length ?? 0) > 0);
  const kept = messages.filter((m, i) => !(m.role === 'user' ? refused(m, messages[i + 1]) : refused(messages[i - 1], m)));
  return kept.length > 0 ? kept : messages; // nothing but refusals: the batch still has to be summarized
}

export interface MemoryKeeperDeps {
  store: MemoryStore;
  chat: ChatFn;
  now(): number;
  canSummarize(): boolean;
  summaryTimeoutMs?: number; // tests only; defaults to SUMMARY_TIMEOUT_MS
  log(line: string): void;
}

export class MemoryKeeper {
  private summarizing = false;
  private promptFailed = false;
  /** Bumped by clearConversation: a summary started in an older epoch is dropped when it finishes. */
  private epoch = 0;
  /** Who the chat in use belongs to; null: none was asked for yet, or it was cleared. */
  private who: string | null = null;

  constructor(private readonly deps: MemoryKeeperDeps) {}

  /**
   * The chat for who she is now (a persona key): null while it goes on, else the messages to begin with.
   * She copies the tone of her own earlier replies, so as someone else she must not see them; nothing is deleted.
   * A chat begins with her real hello: from an empty one she calls tools nobody asked for, and invented examples
   * become false memories.
   */
  chatFor(who: string, hello: CannedLine): ChatMessage[] | null {
    if (who === this.who) return null;
    this.who = who;
    const opening: ChatMessage[] = [
      { role: 'user', content: eventMessage('The user is here and looks at you.') },
      { role: 'assistant', content: `[${hello.emotion}] ${hello.text}` },
    ];
    const { store } = this.deps;
    try {
      const chat = store.chat();
      if (chat?.who !== who) {
        // Chats from before there were personalities belong to the tsundere, or to the user's own character.
        const goesOn = chat === null && (who === 'tsundere' || who.startsWith('own:'));
        store.startChat(who, goesOn ? 0 : store.lastMessageId());
      }
      const whole = store.recentMessages(HISTORY_LOAD, this.chatStart()).length < HISTORY_LOAD;
      return whole ? [...opening, ...this.initialHistory()] : this.initialHistory();
    } catch (e) {
      this.deps.log(`[memory] could not switch the chat: ${e instanceof Error ? e.message : String(e)}`);
      return opening;
    }
  }

  private chatStart(): number {
    return this.deps.store.chat()?.afterId ?? 0;
  }

  /** What the user said before this chat began and no summary covers yet: their words only, without commands. */
  private saidBefore(): string[] {
    const start = this.chatStart();
    if (start === 0) return [];
    const said = this.deps.store
      .unsummarized()
      .filter((m) => m.id <= start && m.role === 'user' && !asksForAction(m.content))
      .slice(-SAID_LINES)
      .map((m) => m.content.replace(/\s+/g, ' ').trim())
      .map((t) => (t.length > SAID_MAX ? `${t.slice(0, SAID_MAX)}…` : t));
    return said.length > 0 ? [`Before this the user said: ${said.join('; ')}`] : [];
  }

  /** The last messages of the chat that goes on. */
  initialHistory(): ChatMessage[] {
    const out: ChatMessage[] = [];
    for (const m of this.deps.store.recentMessages(HISTORY_LOAD, this.chatStart())) {
      // The LIMIT may cut in the middle of an exchange: history starts at a user message.
      if (out.length === 0 && m.role !== 'user') continue;
      if (m.role === 'assistant' && m.tools && m.tools.length > 0) {
        out.push({ role: 'assistant', content: '', toolCalls: m.tools.map((t) => ({ name: t.name, args: t.args })) });
        for (const t of m.tools) out.push({ role: 'tool', toolName: t.name, content: t.result });
      }
      out.push({ role: m.role, content: m.content });
    }
    return out;
  }

  record(user: string, assistant: string, tools: ToolRecord[] = []): void {
    const { store, now } = this.deps;
    store.addExchange(user, assistant, now(), tools);
    void this.maybeSummarize().catch((e) => this.fail(e));
  }

  async maybeSummarize(): Promise<void> {
    if (this.summarizing || !this.deps.canSummarize()) return;
    const pending = this.deps.store.unsummarized();
    if (pending.length <= SUMMARY_TRIGGER) return;
    const old = pending.slice(0, pending.length - HISTORY_LOAD).slice(0, SUMMARY_BATCH_MAX);
    const epoch = this.epoch;
    this.summarizing = true;
    try {
      const transcript = worthSummarizing(old)
        .map((m) => (m.role === 'user' ? `User: ${m.content}` : `Mochi: ${m.content.replace(EMOTION_TAG, '')}`))
        .join('\n');
      const messages: ChatMessage[] = [
        { role: 'system', content: SUMMARY_PROMPT },
        { role: 'user', content: transcript },
      ];
      let text = '';
      // The chat layer returns quietly when aborted: a timeout must not leave a half summary that looks complete.
      const signal = AbortSignal.timeout(this.deps.summaryTimeoutMs ?? SUMMARY_TIMEOUT_MS);
      for await (const c of this.deps.chat(messages, signal)) {
        if (c.type === 'text') text += c.delta;
      }
      if (this.epoch !== epoch) return; // the conversation was cleared meanwhile: old content must not come back
      if (signal.aborted) throw new Error('summary timed out');
      const summary = cleanSummary(text);
      if (!summary) throw new Error('empty summary');
      this.deps.store.addSummary(summary, old[old.length - 1].id, this.deps.now());
    } catch (e) {
      this.fail(e);
    } finally {
      this.summarizing = false;
    }
  }

  /** Forgets all messages and summaries; a summary still in flight is dropped. The chat begins anew. */
  clearConversation(): void {
    this.epoch++;
    this.who = null;
    this.deps.store.clearConversation();
  }

  /** Never throws: a broken store means a turn without memory, not a failed turn. */
  promptMemory(): { facts: string[]; summaries: string[] } {
    try {
      return {
        facts: this.deps.store.facts().map((f) => f.text),
        summaries: [
          ...this.deps.store.recentSummaries(SUMMARIES_IN_PROMPT).map((s) => withoutRefusalSentences(s.text)).filter((t) => t !== ''),
          ...this.saidBefore(),
        ],
      };
    } catch (e) {
      if (!this.promptFailed) {
        this.promptFailed = true;
        this.deps.log(`[memory] prompt memory unavailable: ${e instanceof Error ? e.message : String(e)}`);
      }
      return { facts: [], summaries: [] };
    }
  }

  private fail(e: unknown): void {
    this.deps.log(`[memory] summary failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}
