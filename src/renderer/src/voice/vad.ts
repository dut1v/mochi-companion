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
  private threshold = 0.01;
  private speechMs = 0; // consecutive voiced time before 'speaking'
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
      if (this.total >= this.calibrationMs) this.threshold = Math.max(0.01, this.floor * 3);
      return this.check('waiting');
    }

    if (rms > this.threshold) {
      this.voiceAt = this.total;
      this.silenceRun = 0;
      if (!this.speaking) {
        this.speechMs += dtMs;
        if (this.speechMs >= this.minSpeechMs) this.speaking = true;
      }
    } else if (!this.speaking) {
      this.speechMs = 0; // clicks and noise bursts must be consecutive to count as speech
    } else if (rms < this.threshold * 0.7) {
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
