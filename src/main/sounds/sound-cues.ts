import type { Emotion } from '../../shared/types';
import type { SoundClip, SoundFolder } from './sound-library';
import { hasNya, type SoundPicker } from './sound-picker';

export interface SoundCuesOptions {
  picker: SoundPicker;
  canPlay(): boolean;
  signal: AbortSignal;
  onAudio(seq: number, clip: SoundClip, cue: SoundFolder): void;
  onEnd(count: number): void;
}

/** The sounds of one reply turn: at most one emotion sound, then at most one meow. */
export class SoundCues {
  private text = '';
  private seq = 0;
  private emotionSeen = false;
  private meowed = false;

  constructor(private readonly opts: SoundCuesOptions) {}

  emotion(e: Emotion): void {
    if (this.emotionSeen) return;
    this.emotionSeen = true;
    if (!this.available()) return;
    const clip = this.opts.picker.forEmotion(e);
    if (clip) this.play(clip, e);
  }

  push(delta: string): void {
    this.text += delta;
    // A trailing, still-being-written word must not count: "nya" may become "nyarlathotep".
    this.meow(this.text.replace(/[\p{L}\p{N}_]+$/u, ''));
  }

  end(): void {
    this.meow(this.text);
    if (!this.opts.signal.aborted) this.opts.onEnd(this.seq);
  }

  private meow(text: string): void {
    if (this.meowed || !this.available() || !hasNya(text)) return;
    this.meowed = true;
    const clip = this.opts.picker.nya();
    if (clip) this.play(clip, 'nya');
  }

  private available(): boolean {
    return !this.opts.signal.aborted && this.opts.canPlay();
  }

  private play(clip: SoundClip, cue: SoundFolder): void {
    this.opts.onAudio(this.seq++, clip, cue);
  }
}
