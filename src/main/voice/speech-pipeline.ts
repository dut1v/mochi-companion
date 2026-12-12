import type { Emotion } from '../../shared/types';
import { SentenceSplitter } from './sentences';
import { speakableText } from './speakable';

export type Synthesize = (text: string, signal: AbortSignal) => Promise<Uint8Array>;

export interface SpeechPipelineOptions {
  synthesize: Synthesize;
  canSpeak(): boolean;
  signal: AbortSignal;
  onAudio(seq: number, wav: Uint8Array): void;
  onEnd(count: number): void;
  onError?(err: unknown, sentence: string): void;
}

/** Streaming text in, ordered audio out. Sentences are synthesized strictly one at a time. */
export class SpeechPipeline {
  private readonly splitter = new SentenceSplitter();
  private tail: Promise<void> = Promise.resolve();
  private seq = 0;

  constructor(private readonly opts: SpeechPipelineOptions) {}

  /** Speech has no emotion sounds; present so the pipeline fits `TurnAudio`. */
  emotion(_e: Emotion): void {}

  push(delta: string): void {
    this.enqueue(this.splitter.push(delta));
  }

  end(): void {
    this.enqueue(this.splitter.end());
    this.tail = this.tail.then(() => {
      if (!this.opts.signal.aborted) this.opts.onEnd(this.seq);
    });
  }

  private enqueue(sentences: string[]): void {
    for (const sentence of sentences) {
      const text = speakableText(sentence);
      if (text === '') continue;
      this.tail = this.tail.then(() => this.speak(text));
    }
  }

  private async speak(text: string): Promise<void> {
    const { signal } = this.opts;
    if (signal.aborted || !this.opts.canSpeak()) return;
    try {
      const wav = await this.opts.synthesize(text, signal);
      if (signal.aborted) return;
      this.opts.onAudio(this.seq++, wav);
    } catch (err) {
      if (!signal.aborted) this.opts.onError?.(err, text);
    }
  }
}
