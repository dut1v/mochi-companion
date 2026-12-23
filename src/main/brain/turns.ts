import type {
  CannedLine,
  ConversationEvent,
  Emotion,
  ReplyEvent,
  SpeechEvent,
  SttResult,
  TurnStartEvent
} from '../../shared/types';
import { SoundCues } from '../sounds/sound-cues';
import type { Notices } from '../personality/notices';
import type { SoundPicker } from '../sounds/sound-picker';
import { SpeechPipeline, type Synthesize } from '../voice/speech-pipeline';
import { errorMessage } from './ollama';

const rawMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export type TurnInput = { text: string } | { audio: Uint8Array };

export interface TurnVoice {
  readonly ttsReady: boolean;
  tts: Synthesize;
  stt(audio: Uint8Array, signal: AbortSignal): Promise<SttResult>;
}

/** What turns reply text (and emotion) into audio: TTS speech or pre-recorded sounds. */
export interface TurnAudio {
  emotion(e: Emotion): void;
  push(delta: string): void;
  end(): void;
}

/** How long the model may stay silent before its turn is given up. */
export const FIRST_REPLY_TIMEOUT_MS = 90_000;

/** How long a reply may go quiet between two events before the turn is given up. */
export const TURN_STALL_MS = 120_000;

/** Mochi reacts to something on the PC: a note for the model, or a ready-made line that skips it. */
/** `greet`: the line says hello (she waves with it). */
export type EventTurnInput = { note: string; line?: CannedLine; greet?: true };

type RunInput = TurnInput | { event: EventTurnInput };

export interface TurnRunnerDeps {
  /** Present = 'sounds' mode: clips instead of synthesized speech. */
  sounds?: SoundPicker;
  conversation: {
    send(text: string): AsyncIterable<ConversationEvent>;
    react(note: string): AsyncIterable<ConversationEvent>;
    remember(note: string, line: CannedLine): void;
    cancel(): void;
  };
  voice: TurnVoice;
  notices: Pick<Notices, 'didntCatch' | 'slowBrain'>;
  isMuted(): boolean;
  emit(e: ReplyEvent): void;
  log?(line: string): void;
  /** Defaults to Date.now. */
  now?(): number;
  /** Starts a timer and returns its canceller. Defaults to setTimeout/clearTimeout. */
  setTimer?(ms: number, cb: () => void): () => void;
}

const defaultSetTimer = (ms: number, cb: () => void): (() => void) => {
  const t = setTimeout(cb, ms);
  return () => clearTimeout(t);
};

const TIMED_OUT = Symbol('timed out');

/** Runs one reply turn at a time (text, voice or Mochi's own reaction) and streams ordered events: reply, audio, then speech-end last. */
export class TurnRunner {
  private id = 0;
  private controller: AbortController | null = null;
  /** True from start()/startEvent() until the turn's speech has ended (speech-end) or interrupt(). */
  busy = false;
  /** When the last user turn started; -Infinity before the first. */
  lastUserTurnAt = -Infinity;

  constructor(private readonly deps: TurnRunnerDeps) {}

  start(input: TurnInput): number {
    const blank = 'text' in input ? input.text.trim() === '' : input.audio.length === 0;
    if (blank) return 0;
    this.controller?.abort();
    // Stops the old Ollama stream (a voice turn would otherwise leave it writing a reply nobody sees).
    this.deps.conversation.cancel();
    this.lastUserTurnAt = (this.deps.now ?? Date.now)();
    return this.launch(input);
  }

  /** Mochi's own reaction. Never interrupts a running turn: returns 0 when busy. */
  startEvent(input: EventTurnInput): number {
    if (this.busy) return 0;
    if (!input.line && input.note.trim() === '') return 0;
    return this.launch({ event: input });
  }

  interrupt(): void {
    this.controller?.abort();
    this.controller = null;
    this.busy = false;
    this.deps.conversation.cancel();
  }

  /** Like interrupt, when it is not the overlay that asks: the bubble has to be told, or it waits for the rest of the reply. */
  cut(): void {
    if (!this.busy) return;
    this.interrupt();
    this.deps.emit({ type: 'cut', requestId: this.id });
  }

  private launch(input: RunInput): number {
    const controller = new AbortController();
    this.controller = controller;
    this.busy = true;
    const id = ++this.id;
    // The turn (and busy) lasts until its speech ends, not until run() settles: the pipeline keeps
    // synthesizing after `done`, and interrupt()/start() must still be able to abort that tail.
    const release = (): void => {
      if (this.controller === controller) {
        this.controller = null;
        this.busy = false;
      }
    };
    void this.run(id, controller.signal, input, release).catch((err) => {
      this.deps.log?.(`[turn] failed: ${rawMessage(err)}`);
      release();
    });
    return id;
  }

  private async run(id: number, signal: AbortSignal, input: RunInput, release: () => void): Promise<void> {
    const { deps } = this;
    const isEvent = 'event' in input;
    const emit = (e: ConversationEvent | SpeechEvent | TurnStartEvent): void => {
      if (!signal.aborted) deps.emit({ ...e, requestId: id });
    };
    let sequence = 0;
    const pipeline: TurnAudio = deps.sounds
      ? new SoundCues({
          picker: deps.sounds,
          canPlay: () => !deps.isMuted(),
          signal,
          onAudio: (seq, clip, cue) => {
            emit({ type: 'audio', seq, wav: clip.data, mouth: clip.mouth });
            deps.log?.(`[sounds] ${cue}: ${clip.name}`);
          },
          onEnd: (count) => {
            release();
            emit({ type: 'speech-end', count });
          }
        })
      : new SpeechPipeline({
          synthesize: async (text, s) => {
            const t0 = Date.now();
            const wav = await deps.voice.tts(text, s);
            deps.log?.(`[voice] tts #${sequence++} ${Date.now() - t0} ms: ${text.length} chars`);
            return wav;
          },
          canSpeak: () => deps.voice.ttsReady && !deps.isMuted(),
          signal,
          onAudio: (seq, wav) => emit({ type: 'audio', seq, wav }),
          onEnd: (count) => {
            release();
            emit({ type: 'speech-end', count });
          },
          onError: (err) => deps.log?.(`[voice] tts failed: ${rawMessage(err)}`)
        });
    let ended = false;
    const finish = (): void => {
      if (ended) return;
      ended = true;
      pipeline.end();
    };

    // An event turn never shows an error: it logs it and closes with an empty reply.
    const fail = (message: string, userMessage: string): void => {
      if (isEvent) {
        deps.log?.(`[turn] event line failed: ${message}`);
        emit({ type: 'done', text: '' });
      } else {
        deps.log?.(`[turn] error: ${message}`);
        emit({ type: 'error', message: userMessage });
      }
      finish();
    };

    try {
      if (isEvent) {
        const { note, line, greet } = input.event;
        emit(greet ? { type: 'start', greet } : { type: 'start' });
        if (line) {
          deps.conversation.remember(note, line);
          emit({ type: 'emotion', emotion: line.emotion });
          pipeline.emotion(line.emotion);
          emit({ type: 'text', delta: line.text });
          pipeline.push(line.text);
          emit({ type: 'done', text: line.text });
          return;
        }
      }
      let text: string;
      if ('event' in input) {
        text = input.event.note;
      } else if ('text' in input) {
        text = input.text;
      } else {
        try {
          const heard = await deps.voice.stt(input.audio, signal);
          if (signal.aborted) return;
          deps.log?.(`[voice] heard (${heard.language}, ${heard.ms} ms, ${heard.text.length} chars)`);
          text = heard.text;
        } catch (err) {
          if (signal.aborted) return;
          emit({ type: 'error', message: `Something went wrong with my ears... (${rawMessage(err)})` });
          return;
        }
        if (text.trim() === '') {
          const huh = deps.notices.didntCatch();
          emit({ type: 'emotion', emotion: huh.emotion });
          pipeline.emotion(huh.emotion);
          emit({ type: 'text', delta: huh.text });
          emit({ type: 'done', text: huh.text });
          pipeline.push(huh.text);
          return;
        }
      }

      // Every wait for the next event races a fresh timer: the first wait gets the first-reply limit,
      // later ones the stall limit. The timer is cleared as soon as the wait ends, on every exit path.
      let first = true;
      try {
        const stream = isEvent ? deps.conversation.react(text) : deps.conversation.send(text);
        const iterator = stream[Symbol.asyncIterator]();
        for (;;) {
          let clearTimer: () => void = () => {};
          const pending = iterator.next();
          const next = await new Promise<IteratorResult<ConversationEvent> | typeof TIMED_OUT>((resolve, reject) => {
            clearTimer = (deps.setTimer ?? defaultSetTimer)(first ? FIRST_REPLY_TIMEOUT_MS : TURN_STALL_MS, () =>
              resolve(TIMED_OUT)
            );
            // Handled here too, so a rejection that arrives after the timer won is not left unhandled.
            pending.then(resolve, reject);
          }).finally(() => clearTimer());
          if (next === TIMED_OUT) {
            if (signal.aborted) return;
            deps.conversation.cancel();
            void iterator.return?.(undefined)?.catch(() => {});
            if (first) fail('the model did not answer in time', deps.notices.slowBrain().text);
            else fail('the reply stalled', deps.notices.slowBrain().text);
            return;
          }
          first = false;
          if (next.done) break;
          const e = next.value;
          if (signal.aborted) return;
          if (e.type === 'error') {
            fail(e.message, e.message);
            return;
          }
          emit(e);
          if (e.type === 'emotion') pipeline.emotion(e.emotion);
          else if (e.type === 'text') pipeline.push(e.delta);
          else if (e.type === 'done') finish();
        }
      } catch (err) {
        if (signal.aborted) return;
        fail(rawMessage(err), errorMessage(err));
      }
    } finally {
      // Every non-aborted turn ends its speech exactly once, after its terminal reply event.
      finish();
    }
  }
}
