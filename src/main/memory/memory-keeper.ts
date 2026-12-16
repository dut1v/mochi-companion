import type { ChatFn, ChatMessage } from '../../shared/types';
import type { MemoryStore } from './memory-store';

export const HISTORY_LOAD = 20;
export const SUMMARY_TRIGGER = 40;
export const SUMMARIES_IN_PROMPT = 3;
const SUMMARY_MAX = 600;

export const SUMMARY_PROMPT =
  'Summarize this chat between the user and Mochi in at most 80 words, in English, third person. Keep facts about the user, plans, promises and ongoing topics. No quotes, no lists.';

const EMOTION_TAG = /^\[[a-z]+\]\s*/i;

/** Summaries go back into the system prompt: one line, no emotion tag, capped. */
function cleanSummary(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().replace(EMOTION_TAG, '').slice(0, SUMMARY_MAX).trim();
}

export interface MemoryKeeperDeps {
  store: MemoryStore;
  chat: ChatFn;
  now(): number;
  canSummarize(): boolean;
  log(line: string): void;
}

export class MemoryKeeper {
  private summarizing = false;

  constructor(private readonly deps: MemoryKeeperDeps) {}

  initialHistory(): ChatMessage[] {
    return this.deps.store.recentMessages(HISTORY_LOAD).map((m) => ({ role: m.role, content: m.content }));
  }

  record(user: string, assistant: string): void {
    const { store, now } = this.deps;
    store.addMessage('user', user, now());
    store.addMessage('assistant', assistant, now());
    void this.maybeSummarize().catch((e) => this.fail(e));
  }

  async maybeSummarize(): Promise<void> {
    if (this.summarizing || !this.deps.canSummarize()) return;
    const pending = this.deps.store.unsummarized();
    if (pending.length <= SUMMARY_TRIGGER) return;
    const old = pending.slice(0, pending.length - HISTORY_LOAD);
    this.summarizing = true;
    try {
      const transcript = old
        .map((m) => (m.role === 'user' ? `User: ${m.content}` : `Mochi: ${m.content.replace(EMOTION_TAG, '')}`))
        .join('\n');
      const messages: ChatMessage[] = [
        { role: 'system', content: SUMMARY_PROMPT },
        { role: 'user', content: transcript },
      ];
      let text = '';
      for await (const c of this.deps.chat(messages, new AbortController().signal)) {
        if (c.type === 'text') text += c.delta;
      }
      const summary = cleanSummary(text);
      if (!summary) throw new Error('empty summary');
      this.deps.store.addSummary(summary, old[old.length - 1].id, this.deps.now());
    } catch (e) {
      this.fail(e);
    } finally {
      this.summarizing = false;
    }
  }

  promptMemory(): { facts: string[]; summaries: string[] } {
    return {
      facts: this.deps.store.facts().map((f) => f.text),
      summaries: this.deps.store.recentSummaries(SUMMARIES_IN_PROMPT).map((s) => s.text),
    };
  }

  private fail(e: unknown): void {
    this.deps.log(`[memory] summary failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}
