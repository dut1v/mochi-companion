import type { ChatFn, ChatMessage, ConversationEvent } from '../../shared/types';
import { EmotionStreamParser, type ParsedPiece } from './emotion';
import { errorMessage } from './ollama';

export class Conversation {
  private readonly chat: ChatFn;
  private readonly systemPrompt: () => string;
  private readonly maxHistory: number;
  private messages: ChatMessage[] = [];
  private controller: AbortController | null = null;

  constructor(opts: { chat: ChatFn; systemPrompt: () => string; maxHistory?: number }) {
    this.chat = opts.chat;
    this.systemPrompt = opts.systemPrompt;
    this.maxHistory = opts.maxHistory ?? 20;
  }

  /** Aborts the running turn, if any: its generator ends without a done/error event. */
  cancel(): void {
    this.controller?.abort();
  }

  get history(): readonly ChatMessage[] {
    return this.messages;
  }

  private trim(): void {
    if (this.messages.length > this.maxHistory) this.messages = this.messages.slice(-this.maxHistory);
    let i = 0;
    while (i < this.messages.length && this.messages[i].role !== 'user') i++;
    if (i > 0) this.messages = this.messages.slice(i);
  }

  async *send(userText: string): AsyncGenerator<ConversationEvent> {
    const text = userText.trim();
    if (text === '') return;

    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    const { signal } = controller;

    const userMsg: ChatMessage = { role: 'user', content: text };
    this.messages.push(userMsg);
    this.trim();

    const parser = new EmotionStreamParser();
    let emotion = 'neutral';
    let reply = '';
    let completed = false;
    const handle = (pieces: ParsedPiece[]): ConversationEvent[] => {
      for (const p of pieces) {
        if (p.type === 'emotion') emotion = p.emotion;
        else reply += p.delta;
      }
      return pieces;
    };

    try {
      // Built inside the try: a throwing systemPrompt() takes the same error path (user message removed).
      const outgoing: ChatMessage[] = [{ role: 'system', content: this.systemPrompt() }, ...this.messages];
      for await (const chunk of this.chat(outgoing, signal)) {
        if (signal.aborted) return;
        for (const e of handle(parser.push(chunk))) {
          yield e;
          if (signal.aborted) return;
        }
      }
      if (signal.aborted) return;
      for (const e of handle(parser.end())) {
        yield e;
        if (signal.aborted) return;
      }
      this.messages.push({ role: 'assistant', content: `[${emotion}] ${reply}` });
      this.trim();
      completed = true;
      yield { type: 'done', text: reply };
    } catch (err) {
      completed = true;
      if (signal.aborted) return;
      const idx = this.messages.indexOf(userMsg);
      if (idx >= 0) this.messages.splice(idx, 1);
      yield { type: 'error', message: errorMessage(err) };
    } finally {
      // Early return() by the consumer counts as an abort: release the chat stream.
      if (!completed) controller.abort();
      if (this.controller === controller) this.controller = null;
    }
  }
}
