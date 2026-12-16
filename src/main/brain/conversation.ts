import type { CannedLine, ChatFn, ChatMessage, ConversationEvent } from '../../shared/types';
import { EmotionStreamParser, type ParsedPiece } from './emotion';
import { errorMessage } from './ollama';

/** The marked "user" message the model sees for something that happened on the PC. */
export function eventMessage(note: string): string {
  return `[Something happened on the PC; the user did not say this] ${note} React in character in one short sentence.`;
}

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

  /** The user speaks. */
  send(userText: string): AsyncGenerator<ConversationEvent> {
    return this.turn(userText.trim());
  }

  /** Mochi reacts to something that happened on the PC (the user said nothing). */
  react(note: string): AsyncGenerator<ConversationEvent> {
    return this.turn(note.trim() === '' ? '' : eventMessage(note), true);
  }

  /** Records a canned reaction in the history as if the model had said it. Never calls the model. */
  remember(note: string, line: CannedLine): void {
    this.messages.push({ role: 'user', content: eventMessage(note) });
    this.messages.push({ role: 'assistant', content: `[${line.emotion}] ${line.text}` });
    this.trim();
  }

  /** `dropIfUnanswered`: an aborted or failed turn takes its (event) message back out of the history. */
  private async *turn(text: string, dropIfUnanswered = false): AsyncGenerator<ConversationEvent> {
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
    let answered = false;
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
        if (chunk.type !== 'text') continue;
        for (const e of handle(parser.push(chunk.delta))) {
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
      answered = true;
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
      if (dropIfUnanswered && !answered) {
        const idx = this.messages.indexOf(userMsg);
        if (idx >= 0) this.messages.splice(idx, 1);
      }
      if (this.controller === controller) this.controller = null;
    }
  }
}
