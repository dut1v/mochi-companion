import type { HelperHealth, SttResult, VoiceSettings } from '../../shared/types';
import type { HelperClient } from './helper-client';

export type VoiceStatus = 'disabled' | 'starting' | 'ready' | 'failed';

export class VoiceService {
  private health: HelperHealth | null = null;
  private state: VoiceStatus;

  constructor(
    private readonly client: HelperClient,
    private readonly settings: VoiceSettings
  ) {
    this.state = settings.enabled ? 'starting' : 'disabled';
  }

  get status(): VoiceStatus {
    return this.state;
  }
  get ttsReady(): boolean {
    return this.state === 'ready' && !!this.health?.tts.ready;
  }
  get sttReady(): boolean {
    return this.state === 'ready' && !!this.health?.stt.ready;
  }

  setHealth(h: HelperHealth | null): void {
    this.health = h;
    this.state = h ? 'ready' : 'failed';
  }

  tts(text: string, signal: AbortSignal): Promise<Uint8Array> {
    return this.client.tts({ text, voice: this.settings.voice, speed: this.settings.speed }, signal);
  }
  stt(audio: Uint8Array, signal: AbortSignal): Promise<SttResult> {
    return this.client.stt(audio, signal);
  }

  /** What does not work after the start, by the name of the notice that says so. */
  startupTrouble(): 'noEars' | 'noVoice' | null {
    if (this.settings.mode !== 'speech') {
      return this.state === 'failed' || (this.state === 'ready' && !this.sttReady) ? 'noEars' : null;
    }
    if (this.state === 'failed' || (this.state === 'ready' && !this.ttsReady)) return 'noVoice';
    return null;
  }
}
