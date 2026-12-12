import { NOTICE_HEARD_NOTHING, NOTICE_MIC } from '../../../shared/notices';
import type { Notice } from '../../../shared/types';

export interface Recording {
  audio: Uint8Array;
  /** performance.now() clock */
  speechEndAt: number;
}

export interface Recorder {
  /** Rejects if there is no microphone or it is denied. */
  start(onEnd: (reason: 'speech-end' | 'no-speech') => void): Promise<void>;
  /** null: nothing usable (no speech detected). */
  stop(): Promise<Recording | null>;
  cancel(): void;
}

export interface VoiceInputDeps {
  recorder: Recorder;
  beforeListen(): void;
  submit(rec: Recording): void;
  notice(n: Notice): void;
  onListening(on: boolean): void;
  now?(): number;
}

const DEBOUNCE_MS = 300;

export class VoiceInput {
  private current: 'idle' | 'starting' | 'listening' | 'stopping' = 'idle';
  private lastAccepted = -Infinity;
  private cancelledWhileStopping = false;

  constructor(private readonly deps: VoiceInputDeps) {}

  get state(): 'idle' | 'starting' | 'listening' | 'stopping' {
    return this.current;
  }

  async toggle(): Promise<void> {
    const now = (this.deps.now ?? (() => performance.now()))();
    if (this.current === 'starting' || this.current === 'stopping') return;
    if (now - this.lastAccepted < DEBOUNCE_MS) return;
    this.lastAccepted = now;
    if (this.current === 'listening') return this.finishListening();
    return this.begin();
  }

  /** Drops an unfinished recording without submitting it or showing a notice (quiet mode hides her). */
  cancel(): void {
    if (this.current === 'stopping') {
      this.cancelledWhileStopping = true;
      return;
    }
    if (this.current !== 'listening' && this.current !== 'starting') return;
    this.deps.recorder.cancel();
    this.deps.onListening(false);
    this.current = 'idle';
  }

  private async begin(): Promise<void> {
    this.current = 'starting';
    try {
      this.deps.beforeListen();
      await this.deps.recorder.start((reason) => this.onEnd(reason));
    } catch (err) {
      if (this.current !== 'starting') return; // cancelled while starting: nothing to report
      console.error('[voice] could not start recording:', err);
      this.deps.notice(NOTICE_MIC);
      this.deps.onListening(false);
      this.current = 'idle';
      return;
    }
    if (this.current !== 'starting') {
      // cancel() came in while the recorder was starting
      this.deps.recorder.cancel();
      return;
    }
    this.current = 'listening';
    this.deps.onListening(true);
  }

  private onEnd(reason: 'speech-end' | 'no-speech'): void {
    if (this.current !== 'listening') return;
    if (reason === 'no-speech') {
      this.deps.recorder.cancel();
      this.deps.onListening(false);
      this.current = 'idle';
      this.deps.notice(NOTICE_HEARD_NOTHING);
      return;
    }
    void this.finishListening();
  }

  private async finishListening(): Promise<void> {
    this.current = 'stopping';
    this.cancelledWhileStopping = false;
    let rec: Recording | null = null;
    let failed = false;
    try {
      rec = await this.deps.recorder.stop();
    } catch (err) {
      failed = true;
      console.error('[voice] recording failed:', err);
      if (!this.cancelledWhileStopping) this.deps.notice(NOTICE_MIC);
    }
    this.deps.onListening(false);
    this.current = 'idle';
    if (this.cancelledWhileStopping) {
      this.cancelledWhileStopping = false;
      return;
    }
    if (rec) this.deps.submit(rec);
    else if (!failed) this.deps.notice(NOTICE_HEARD_NOTHING);
  }
}
