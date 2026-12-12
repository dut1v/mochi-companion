import { PlaybackPlan } from './playback-plan';

/**
 * Plays the WAV chunks of a spoken turn in seq order through Web Audio:
 * AudioContext -> Gain(volume) -> Analyser -> destination. Thin glue; the ordering lives in PlaybackPlan.
 */
export class SpeechPlayer {
  private readonly ctx = new AudioContext();
  private readonly gain = this.ctx.createGain();
  private readonly analyser = this.ctx.createAnalyser();
  private readonly samples: Float32Array<ArrayBuffer>;
  private readonly plan = new PlaybackPlan<{ buffer: AudioBuffer; mouth: boolean }>();
  private source: AudioBufferSourceNode | null = null;
  private sourceMouth = true; // the playing chunk moves the mouth (false for purring)
  private generation = 0; // bumped by stop(): late decodes of an older turn are dropped
  private started = false; // onStart already fired for this turn
  private idleCb: () => void = () => {};
  private startCb: () => void = () => {};

  constructor(volume: number) {
    this.gain.gain.value = volume;
    this.analyser.fftSize = 1024;
    this.samples = new Float32Array(this.analyser.fftSize);
    this.gain.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
  }

  onIdle(cb: () => void): void {
    this.idleCb = cb;
  }

  onStart(cb: () => void): void {
    this.startCb = cb;
  }

  setVolume(v: number): void {
    this.gain.gain.value = v;
  }

  enqueue(seq: number, wav: Uint8Array, mouth = true): void {
    const generation = this.generation;
    const copy = wav.slice().buffer; // decodeAudioData detaches its input
    void this.ctx.resume();
    this.ctx.decodeAudioData(copy).then(
      (buffer) => this.decoded(generation, seq, { buffer, mouth }),
      (err) => {
        console.warn('[voice] chunk decode failed:', err);
        this.decoded(generation, seq, null);
      }
    );
  }

  end(count: number): void {
    this.plan.end(count);
    this.pump();
  }

  stop(): void {
    this.generation++;
    this.plan.reset();
    this.started = false;
    const source = this.source;
    this.source = null;
    if (source) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // already stopped
      }
      source.disconnect();
    }
    this.idleCb();
  }

  level(): number {
    if (!this.source || !this.sourceMouth) return 0;
    this.analyser.getFloatTimeDomainData(this.samples);
    let sum = 0;
    for (const s of this.samples) sum += s * s;
    return Math.sqrt(sum / this.samples.length);
  }

  private decoded(generation: number, seq: number, item: { buffer: AudioBuffer; mouth: boolean } | null): void {
    if (generation !== this.generation) return;
    this.plan.add(seq, item);
    this.pump();
  }

  private pump(): void {
    if (this.source) return; // something is playing; its `ended` pumps again
    const step = this.plan.next();
    if (step.kind === 'wait') return;
    if (step.kind === 'done') {
      this.started = false;
      this.idleCb();
      return;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = step.item.buffer;
    this.sourceMouth = step.item.mouth;
    source.connect(this.gain);
    source.onended = () => {
      if (this.source !== source) return;
      source.disconnect();
      this.source = null;
      this.pump();
    };
    this.source = source;
    source.start();
    if (!this.started) {
      this.started = true;
      this.startCb();
    }
  }
}
