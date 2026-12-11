import { EnergyVad } from './vad';
import type { Recorder, Recording } from './voice-input';

const FRAME_MS = 30;
const STOP_TIMEOUT_MS = 2000;

/** Mic capture (webm/opus) + energy VAD. Thin browser glue; verified by hand. */
export class MicRecorder implements Recorder {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private media: MediaRecorder | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private vad: EnergyVad | null = null;
  private chunks: Blob[] = [];
  private startPerf = 0;
  private heardSpeech = false;

  constructor(private readonly opts: { silenceMs: number }) {}

  async start(onEnd: (reason: 'speech-end' | 'no-speech') => void): Promise<void> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    this.stream = stream;
    try {
      this.chunks = [];
      this.heardSpeech = false;
      const media = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
      media.ondataavailable = (e) => {
        if (e.data.size > 0) this.chunks.push(e.data);
      };
      this.media = media;

      const ctx = new AudioContext();
      this.ctx = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const vad = new EnergyVad({ silenceMs: this.opts.silenceMs });
      this.vad = vad;

      this.startPerf = performance.now();
      media.start(250);
      let ended = false;
      let lastTick = this.startPerf;
      this.timer = setInterval(() => {
        // Measured, not assumed: real timer ticks drift and get throttled.
        const nowPerf = performance.now();
        const dt = nowPerf - lastTick;
        lastTick = nowPerf;
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const state = vad.push(Math.sqrt(sum / buf.length), dt);
        if (state === 'speaking') this.heardSpeech = true;
        if (!ended && (state === 'speech-end' || state === 'no-speech')) {
          ended = true;
          this.clearTimer();
          onEnd(state);
        }
      }, FRAME_MS);
    } catch (err) {
      this.release();
      throw err;
    }
  }

  async stop(): Promise<Recording | null> {
    const media = this.media;
    this.clearTimer();
    if (!media) return null;
    try {
      // Settle on 'stop', on a recorder 'error', or after a timeout; then use whatever chunks we have.
      const stopped = new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, STOP_TIMEOUT_MS);
        const done = () => {
          clearTimeout(timer);
          resolve();
        };
        media.addEventListener('stop', done, { once: true });
        media.addEventListener('error', done, { once: true });
      });
      if (media.state !== 'inactive') media.stop();
      await stopped;
      const heard = this.heardSpeech;
      const speechEndAt = this.startPerf + (this.vad?.lastVoiceAtMs ?? 0);
      if (!heard || this.chunks.length === 0) return null;
      const blob = new Blob(this.chunks, { type: 'audio/webm' });
      const audio = new Uint8Array(await blob.arrayBuffer());
      return { audio, speechEndAt };
    } finally {
      this.release();
    }
  }

  cancel(): void {
    this.clearTimer();
    if (this.media && this.media.state !== 'inactive') this.media.stop();
    this.release();
  }

  private clearTimer(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private release(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.stream = null;
    this.ctx = null;
    this.media = null;
    this.vad = null;
    this.chunks = [];
  }
}
