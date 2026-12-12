import { describe, expect, it } from 'vitest';
import { SPEECH_TAIL_MS, SpeechTurn } from './speech-turn';

function setup() {
  const calls: string[] = [];
  const turn = new SpeechTurn({
    enqueue: (seq, _wav, mouth) => calls.push(`enqueue ${seq} ${mouth}`),
    end: (count) => calls.push(`end ${count}`),
    stop: () => calls.push('stop'),
    finish: () => calls.push('finish'),
    finishAfterAudio: () => calls.push('finishAfterAudio'),
    audioDone: (ms) => calls.push(`audioDone ${ms}`)
  });
  turn.begin();
  calls.length = 0;
  return { turn, calls };
}
const wav = new Uint8Array(1);

describe('SpeechTurn', () => {
  it('(a) audio, speech-end, idle: bubble hides after the tail', () => {
    const { turn, calls } = setup();
    turn.audio(0, wav, true);
    turn.speechEnd(1);
    expect(calls).toEqual(['enqueue 0 true', 'finishAfterAudio', 'end 1']);
    turn.idle();
    expect(calls.at(-1)).toBe(`audioDone ${SPEECH_TAIL_MS}`);
    expect(SPEECH_TAIL_MS).toBe(1500);
    turn.idle(); // a second idle does not re-arm
    expect(calls.filter((c) => c.startsWith('audioDone'))).toHaveLength(1);
  });

  it('(b) speech-end(0) finishes the bubble', () => {
    const { turn, calls } = setup();
    turn.speechEnd(0);
    expect(calls).toEqual(['finish']);
  });

  it('(c) error then late audio and speech-end are ignored, bubble finished once', () => {
    const { turn, calls } = setup();
    turn.audio(0, wav, true);
    turn.error();
    turn.audio(1, wav, true);
    turn.speechEnd(2);
    turn.idle();
    expect(calls).toEqual(['enqueue 0 true', 'stop', 'finish']);
  });

  it('(d) mute mid-stream: late audio ignored, speech-end finishes the bubble', () => {
    const { turn, calls } = setup();
    turn.audio(0, wav, true);
    turn.mute();
    turn.audio(1, wav, true);
    turn.speechEnd(3);
    expect(calls).toEqual(['enqueue 0 true', 'stop', 'finish']);
    turn.idle();
    expect(calls).toEqual(['enqueue 0 true', 'stop', 'finish']); // nothing pending: no audioDone
  });

  it('mute after speech-end: idle hides the bubble soon', () => {
    const { turn, calls } = setup();
    turn.audio(0, wav, true);
    turn.speechEnd(1);
    turn.mute();
    turn.idle();
    expect(calls.at(-1)).toBe(`audioDone ${SPEECH_TAIL_MS}`);
  });

  it('(e) a new turn clears both flags', () => {
    const { turn, calls } = setup();
    turn.error();
    turn.begin();
    turn.mute();
    turn.begin();
    calls.length = 0;
    turn.audio(0, wav, true);
    turn.speechEnd(1);
    expect(calls).toEqual(['enqueue 0 true', 'finishAfterAudio', 'end 1']);
  });

  it('interrupt drops the pending hide', () => {
    const { turn, calls } = setup();
    turn.speechEnd(1);
    turn.interrupt();
    turn.idle();
    expect(calls.filter((c) => c.startsWith('audioDone'))).toHaveLength(0);
  });

  it('passes the mouth flag through', () => {
    const { turn, calls } = setup();
    turn.audio(0, wav, false);
    expect(calls).toEqual(['enqueue 0 false']);
  });
});
