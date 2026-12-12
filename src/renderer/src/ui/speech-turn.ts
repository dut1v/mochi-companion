export const SPEECH_TAIL_MS = 1500;

export interface SpeechTurnIo {
  enqueue(seq: number, wav: Uint8Array, mouth: boolean): void;
  end(count: number): void;
  stop(): void;
  /** Hide the bubble after the text-length delay (drops any wait for audio). */
  finish(): void;
  /** Hide the bubble at the later of the text-length delay and audioDone() + tail. */
  finishAfterAudio(): void;
  /** The sound is over: the bubble may hide `tailMs` later (but not before the text delay). */
  audioDone(tailMs: number): void;
}

/** Bookkeeping of one turn's speech: what audio / speech-end / idle / error / mute do to the player and bubble. */
export class SpeechTurn {
  private speechPending = false; // speech-end arrived with audio: hide the bubble once the voice is done
  private failed = false; // the turn ended in an error
  private silenced = false; // muted mid-turn: the rest of the turn stays silent

  constructor(private readonly io: SpeechTurnIo) {}

  /** A new turn starts (clears the flags and cuts any old voice). */
  begin(): void {
    this.speechPending = false;
    this.failed = false;
    this.silenced = false;
    this.io.stop();
  }

  audio(seq: number, wav: Uint8Array, mouth: boolean): void {
    if (this.failed || this.silenced) return;
    this.io.enqueue(seq, wav, mouth);
  }

  speechEnd(count: number): void {
    if (this.failed) return;
    if (count === 0 || this.silenced) {
      this.io.finish();
      return;
    }
    this.speechPending = true;
    this.io.finishAfterAudio();
    this.io.end(count);
  }

  /** The player ran out of audio (after end) or was stopped. */
  idle(): void {
    if (!this.speechPending) return;
    this.speechPending = false;
    this.io.audioDone(SPEECH_TAIL_MS);
  }

  error(): void {
    this.speechPending = false;
    this.failed = true;
    this.io.stop();
    this.io.finish();
  }

  /** Voice muted: cut the sound; a reply already complete hides soon via idle(). */
  mute(): void {
    this.silenced = true; // stays set (even if unmuted) until the next begin()
    this.io.stop();
  }

  interrupt(): void {
    this.speechPending = false;
    this.io.stop();
  }
}
