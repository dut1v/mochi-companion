export const MIN_THRESHOLD = 0.006;
/** Speech starts when the voiced time within the last SPEECH_WINDOW_MS reaches minSpeechMs. */
export const SPEECH_WINDOW_MS = 400;

export interface VadOptions {
  silenceMs: number;
  noSpeechMs?: number;
  maxMs?: number;
  calibrationMs?: number;
  minSpeechMs?: number;
}

export type VadState = 'waiting' | 'speaking' | 'speech-end' | 'no-speech';

/** Energy-based voice activity detector. Feed it frame RMS levels; it reports when speech starts and ends. */
export class EnergyVad {
  private readonly silenceMs: number;
  private readonly noSpeechMs: number;
  private readonly maxMs: number;
  private readonly calibrationMs: number;
  private readonly minSpeechMs: number;

  private total = 0;
  private floor = Infinity;
  private threshold = MIN_THRESHOLD;
  private recent: { end: number; ms: number; voiced: boolean }[] = []; // frames in the last SPEECH_WINDOW_MS
  private silenceRun = 0;
  private speaking = false;
  private voiceAt = 0;
  private final: VadState | null = null;

  constructor(opts: VadOptions) {
    this.silenceMs = opts.silenceMs;
    this.noSpeechMs = opts.noSpeechMs ?? 6000;
    this.maxMs = opts.maxMs ?? 30000;
    this.calibrationMs = opts.calibrationMs ?? 300;
    this.minSpeechMs = opts.minSpeechMs ?? 150;
  }

  get lastVoiceAtMs(): number {
    return this.voiceAt;
  }

  push(rms: number, dtMs: number): VadState {
    if (this.final) return this.final;
    const wasCalibrating = this.total < this.calibrationMs;
    this.total += dtMs;

    if (wasCalibrating) {
      this.floor = Math.min(this.floor, rms);
      if (this.total >= this.calibrationMs) this.threshold = Math.max(MIN_THRESHOLD, this.floor * 3);
      return this.check('waiting');
    }

    const voiced = rms > this.threshold;
    if (!this.speaking) {
      this.recent.push({ end: this.total, ms: dtMs, voiced });
      while (this.recent.length > 0 && this.recent[0].end <= this.total - SPEECH_WINDOW_MS) this.recent.shift();
    }

    if (voiced) {
      this.voiceAt = this.total;
      this.silenceRun = 0;
      if (!this.speaking) {
        // Quiet speech flickers around the threshold: count voiced time inside a sliding window,
        // not a consecutive run. Isolated clicks still add up to far less than minSpeechMs.
        const voicedMs = this.recent.reduce((sum, f) => sum + (f.voiced ? f.ms : 0), 0);
        if (voicedMs >= this.minSpeechMs) {
          this.speaking = true;
          this.recent = [];
        }
      }
    } else if (this.speaking && rms < this.threshold * 0.7) {
      this.silenceRun += dtMs;
      if (this.silenceRun >= this.silenceMs) return this.finish('speech-end');
    }
    return this.check(this.speaking ? 'speaking' : 'waiting');
  }

  private check(state: VadState): VadState {
    if (this.total >= this.maxMs) return this.finish('speech-end');
    if (!this.speaking && this.total >= this.noSpeechMs) return this.finish('no-speech');
    return state;
  }

  private finish(state: VadState): VadState {
    this.final = state;
    return state;
  }
}
