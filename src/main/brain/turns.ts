import { DIDNT_CATCH } from '../../shared/notices';
import type { ConversationEvent, Emotion, ReplyEvent, SpeechEvent, SttResult } from '../../shared/types';
import { SoundCues } from '../sounds/sound-cues';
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

export interface TurnRunnerDeps {
  /** Present = 'sounds' mode: clips instead of synthesized speech. */
  sounds?: SoundPicker;
  conversation: { send(text: string): AsyncIterable<ConversationEvent>; cancel(): void };
  voice: TurnVoice;
  isMuted(): boolean;
  emit(e: ReplyEvent): void;
  log?(line: string): void;
}

/** Runs one reply turn at a time (text or voice) and streams ordered events: reply, audio, then speech-end last. */
export class TurnRunner {
  private id = 0;
  private controller: AbortController | null = null;

  constructor(private readonly deps: TurnRunnerDeps) {}

  start(input: TurnInput): number {
    const blank = 'text' in input ? input.text.trim() === '' : input.audio.length === 0;
    if (blank) return 0;
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    const id = ++this.id;
    void this.run(id, controller.signal, input).catch((err) => {
      this.deps.log?.(`[turn] failed: ${rawMessage(err)}`);
    });
    return id;
  }

  interrupt(): void {
    this.controller?.abort();
    this.controller = null;
    this.deps.conversation.cancel();
  }

  private async run(id: number, signal: AbortSignal, input: TurnInput): Promise<void> {
    const { deps } = this;
    const emit = (e: ConversationEvent | SpeechEvent): void => {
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
          onEnd: (count) => emit({ type: 'speech-end', count })
        })
      : new SpeechPipeline({
          synthesize: async (text, s) => {
            const t0 = Date.now();
            const wav = await deps.voice.tts(text, s);
            deps.log?.(`[voice] tts #${sequence++} ${Date.now() - t0} ms: "${text}"`);
            return wav;
          },
          canSpeak: () => deps.voice.ttsReady && !deps.isMuted(),
          signal,
          onAudio: (seq, wav) => emit({ type: 'audio', seq, wav }),
          onEnd: (count) => emit({ type: 'speech-end', count }),
          onError: (err) => deps.log?.(`[voice] tts failed: ${rawMessage(err)}`)
        });
    let ended = false;
    const finish = (): void => {
      if (ended) return;
      ended = true;
      pipeline.end();
    };

    try {
      let text: string;
      if ('text' in input) {
        text = input.text;
      } else {
        try {
          const heard = await deps.voice.stt(input.audio, signal);
          if (signal.aborted) return;
          deps.log?.(`[voice] heard (${heard.language}, ${heard.ms} ms): "${heard.text}"`);
          text = heard.text;
        } catch (err) {
          if (signal.aborted) return;
          emit({ type: 'error', message: `Something went wrong with my ears... (${rawMessage(err)})` });
          return;
        }
        if (text.trim() === '') {
          emit({ type: 'emotion', emotion: 'annoyed' });
          pipeline.emotion('annoyed');
          emit({ type: 'text', delta: DIDNT_CATCH });
          emit({ type: 'done', text: DIDNT_CATCH });
          pipeline.push(DIDNT_CATCH);
          return;
        }
      }

      try {
        for await (const e of deps.conversation.send(text)) {
          if (signal.aborted) return;
          emit(e);
          if (e.type === 'error') deps.log?.(`[turn] error: ${e.message}`);
          if (e.type === 'emotion') pipeline.emotion(e.emotion);
          else if (e.type === 'text') pipeline.push(e.delta);
          else if (e.type === 'done' || e.type === 'error') finish();
        }
      } catch (err) {
        deps.log?.(`[turn] error: ${rawMessage(err)}`);
        emit({ type: 'error', message: errorMessage(err) });
      }
    } finally {
      // Every non-aborted turn ends its speech exactly once, after its terminal reply event.
      finish();
    }
  }
}
