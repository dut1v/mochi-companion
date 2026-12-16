import type { CannedLine, ChatFn, ChatMessage, ConversationEvent, ToolCall, ToolSchema } from '../../shared/types';
import { EmotionStreamParser } from './emotion';
import { ToolsUnsupportedError, errorMessage } from './ollama';
import type { ToolContext, ToolResult } from '../tools/registry';

/** The marked "user" message the model sees for something that happened on the PC. */
export function eventMessage(note: string): string {
  return `[Something happened on the PC; the user did not say this] ${note} React in character in one short sentence.`;
}

/** Tool rounds per user turn; the round after them is asked without tools. */
export const MAX_TOOL_ROUNDS = 2;

export interface ConversationTools {
  schemas(): ToolSchema[];
  call(c: ToolCall, ctx: ToolContext): Promise<ToolResult>;
}

interface RoundResult {
  calls: ToolCall[];
  text: string;
  emotion: string;
}

export class Conversation {
  private readonly chat: ChatFn;
  private readonly systemPrompt: () => string;
  private readonly maxHistory: number;
  private messages: ChatMessage[] = [];
  private controller: AbortController | null = null;

  private readonly tools?: ConversationTools;
  private readonly onExchange?: (user: string, assistant: string) => void;
  private readonly now: () => number;
  private readonly log: (line: string) => void;

  constructor(opts: {
    chat: ChatFn;
    systemPrompt: () => string;
    maxHistory?: number;
    tools?: ConversationTools;
    onExchange?: (user: string, assistant: string) => void;
    initialHistory?: ChatMessage[];
    now?: () => number;
    log?: (line: string) => void;
  }) {
    this.chat = opts.chat;
    this.systemPrompt = opts.systemPrompt;
    this.maxHistory = opts.maxHistory ?? 20;
    this.tools = opts.tools;
    this.onExchange = opts.onExchange;
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? ((line) => console.log(line));
    if (opts.initialHistory) {
      this.messages = [...opts.initialHistory];
      this.trim();
    }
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

    let emotion = 'neutral';
    let emittedEmotion = false;
    let reply = '';
    let completed = false;
    let answered = false;
    const isSend = !dropIfUnanswered;

    // One model round: a fresh parser, events streamed out, tool calls collected.
    const self = this;
    async function* runRound(outgoing: ChatMessage[], tools: ToolSchema[] | undefined, round: number): AsyncGenerator<ConversationEvent, RoundResult> {
      const parser = new EmotionStreamParser();
      const calls: ToolCall[] = [];
      let text = '';
      let roundEmotion = 'neutral';
      const pieces = function* (ps: ReturnType<EmotionStreamParser['push']>): Generator<ConversationEvent> {
        for (const p of ps) {
          if (p.type === 'emotion') {
            roundEmotion = p.emotion;
            // An untagged later round must not wipe out the mood the turn already showed.
            if (round > 0 && p.emotion === 'neutral' && emittedEmotion) continue;
            emotion = p.emotion;
            emittedEmotion = true;
            yield p;
          } else {
            if (text === '' && round > 0 && reply !== '') {
              reply += ' ';
              yield { type: 'text', delta: ' ' };
            }
            text += p.delta;
            reply += p.delta;
            yield p;
          }
        }
      };
      const stream = tools ? self.chat(outgoing, signal, { tools }) : self.chat(outgoing, signal);
      for await (const chunk of stream) {
        if (signal.aborted) return { calls, text, emotion: roundEmotion };
        if (chunk.type === 'tool-calls') {
          calls.push(...chunk.calls);
          continue;
        }
        for (const e of pieces(parser.push(chunk.delta))) {
          yield e;
          if (signal.aborted) return { calls, text, emotion: roundEmotion };
        }
      }
      if (signal.aborted) return { calls, text, emotion: roundEmotion };
      for (const e of pieces(parser.end())) {
        yield e;
        if (signal.aborted) return { calls, text, emotion: roundEmotion };
      }
      return { calls, text, emotion: roundEmotion };
    }

    try {
      // Built inside the try: a throwing systemPrompt() takes the same error path (user message removed).
      const outgoing: ChatMessage[] = [{ role: 'system', content: this.systemPrompt() }, ...this.messages];
      let toolsOn = isSend && this.tools !== undefined;
      for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
        const offered = toolsOn && round < MAX_TOOL_ROUNDS ? this.tools!.schemas() : undefined;
        let result: RoundResult;
        try {
          result = yield* runRound(outgoing, offered, round);
        } catch (err) {
          if (round === 0 && offered && err instanceof ToolsUnsupportedError && !signal.aborted) {
            this.log('[brain] model refused tools, answering without them');
            toolsOn = false;
            result = yield* runRound(outgoing, undefined, round);
          } else {
            throw err;
          }
        }
        if (signal.aborted) return;
        if (!offered || result.calls.length === 0) break;

        const results: ToolResult[] = [];
        const ctx: ToolContext = { signal, now: this.now };
        for (const call of result.calls) {
          results.push(await this.tools!.call(call, ctx));
          if (signal.aborted) return;
        }
        if (!results.some((r) => r.followUp) && result.text.trim() !== '') break;

        outgoing.push({
          role: 'assistant',
          content: result.text.trim() === '' ? '' : `[${result.emotion}] ${result.text}`,
          toolCalls: result.calls,
        });
        results.forEach((r, i) => {
          outgoing.push({ role: 'tool', toolName: result.calls[i].name, content: r.text });
          if (r.image) {
            outgoing.push({
              role: 'user',
              content: '[The screenshot you asked for. Answer the question about it.]',
              images: [r.image],
            });
          }
        });
      }
      const assistantContent = `[${emotion}] ${reply}`;
      this.messages.push({ role: 'assistant', content: assistantContent });
      this.trim();
      completed = true;
      answered = true;
      if (isSend) {
        try {
          this.onExchange?.(text, assistantContent);
        } catch (e) {
          // memory keeping must never break a turn; log the message only, never the exchange
          this.log(`[memory] saving the exchange failed: ${errorMessage(e)}`);
        }
      }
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
