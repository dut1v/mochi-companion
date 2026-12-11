import { describe, expect, it } from 'vitest';
import { SPEECH_TAIL_MS, SpeechTurn } from './speech-turn';

function setup() {
  const calls: string[] = [];
  const turn = new SpeechTurn({
    enqueue: (seq) => calls.push(`enqueue ${seq}`),
    end: (count) => calls.push(`end ${count}`),
    stop: () => calls.push('stop'),
    finish: () => calls.push('finish'),
    finishAfter: (ms) => calls.push(`finishAfter ${ms}`)
  });
  turn.begin();
  calls.length = 0;
  return { turn, calls };
}
const wav = new Uint8Array(1);

describe('SpeechTurn', () => {
  it('(a) audio, speech-end, idle: bubble hides after the tail', () => {
    const { turn, calls } = setup();
    turn.audio(0, wav);
    turn.speechEnd(1);
    expect(calls).toEqual(['enqueue 0', 'end 1']);
    turn.idle();
    expect(calls.at(-1)).toBe(`finishAfter ${SPEECH_TAIL_MS}`);
    turn.idle(); // a second idle does not re-arm
    expect(calls.filter((c) => c.startsWith('finishAfter'))).toHaveLength(1);
  });

  it('(b) speech-end(0) finishes the bubble', () => {
    const { turn, calls } = setup();
    turn.speechEnd(0);
    expect(calls).toEqual(['finish']);
  });

  it('(c) error then late audio and speech-end are ignored, bubble finished once', () => {
    const { turn, calls } = setup();
    turn.error();
    turn.audio(0, wav);
    turn.speechEnd(2);
    turn.idle();
    expect(calls).toEqual(['stop', 'finish']);
  });

  it('(d) mute mid-stream: late audio ignored, speech-end finishes the bubble', () => {
    const { turn, calls } = setup();
    turn.audio(0, wav);
    turn.mute();
    turn.audio(1, wav);
    turn.speechEnd(3);
    expect(calls).toEqual(['enqueue 0', 'stop', 'finish']);
    turn.idle();
    expect(calls).toEqual(['enqueue 0', 'stop', 'finish']); // nothing pending: no finishAfter
  });

  it('mute after speech-end: idle hides the bubble soon', () => {
    const { turn, calls } = setup();
    turn.audio(0, wav);
    turn.speechEnd(1);
    turn.mute();
    turn.idle();
    expect(calls.at(-1)).toBe(`finishAfter ${SPEECH_TAIL_MS}`);
  });

  it('(e) a new turn clears both flags', () => {
    const { turn, calls } = setup();
    turn.error();
    turn.begin();
    turn.mute();
    turn.begin();
    calls.length = 0;
    turn.audio(0, wav);
    turn.speechEnd(1);
    expect(calls).toEqual(['enqueue 0', 'end 1']);
  });

  it('interrupt drops the pending hide', () => {
    const { turn, calls } = setup();
    turn.speechEnd(1);
    turn.interrupt();
    turn.idle();
    expect(calls.filter((c) => c.startsWith('finishAfter'))).toHaveLength(0);
  });
});
