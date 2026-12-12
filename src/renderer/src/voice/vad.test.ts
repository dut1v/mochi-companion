import { describe, expect, it } from 'vitest';
import { EnergyVad, type VadState } from './vad';

const FRAME = 30;

/** Feeds `ms` of constant level in 30 ms frames; returns the state after every frame. */
function feed(vad: EnergyVad, rms: number, ms: number): VadState[] {
  const out: VadState[] = [];
  for (let t = 0; t < ms; t += FRAME) out.push(vad.push(rms, FRAME));
  return out;
}

describe('EnergyVad', () => {
  it('no speech ends with no-speech', () => {
    const vad = new EnergyVad({ silenceMs: 1000 });
    const states: VadState[] = [];
    for (let t = FRAME; t <= 6300; t += FRAME) states.push(vad.push(0.005, FRAME));
    states.forEach((s, i) => {
      const elapsed = (i + 1) * FRAME;
      expect(s).toBe(elapsed < 6000 ? 'waiting' : 'no-speech');
    });
  });

  it('speech then silence ends with speech-end', () => {
    const vad = new EnergyVad({ silenceMs: 1000 });
    feed(vad, 0.005, 300);
    const speech = feed(vad, 0.1, 600);
    expect(speech[speech.length - 1]).toBe('speaking');
    expect(speech).toContain('speaking');
    let elapsedSilence = 0;
    let end = -1;
    while (end < 0 && elapsedSilence < 3000) {
      elapsedSilence += FRAME;
      const s = vad.push(0.005, FRAME);
      if (s === 'speech-end') end = elapsedSilence;
      else expect(s).toBe('speaking');
    }
    expect(end).toBe(1020); // first 30 ms frame where accumulated silence >= 1000
    expect(vad.lastVoiceAtMs).toBe(900);
  });

  it('a short click is not speech', () => {
    const vad = new EnergyVad({ silenceMs: 1000 });
    feed(vad, 0.005, 300);
    const all = [...feed(vad, 0.2, 60), ...feed(vad, 0.005, 6000)];
    expect(all).not.toContain('speaking');
    expect(all[all.length - 1]).toBe('no-speech');
  });

  it('scattered clicks never add up to speech', () => {
    const vad = new EnergyVad({ silenceMs: 1000, noSpeechMs: 2000 });
    feed(vad, 0.005, 300);
    const states: VadState[] = [];
    // fast typing: one 20 ms click every 120 ms for 2 s
    for (let i = 0; i < 100; i++) states.push(vad.push(i % 6 === 0 ? 0.2 : 0.005, 20));
    expect(states).not.toContain('speaking');
    expect(states[states.length - 1]).toBe('no-speech');
  });

  it('quiet speech from the hands-on log is heard', () => {
    const vad = new EnergyVad({ silenceMs: 1000 });
    feed(vad, 0.0001, 300);
    const states: VadState[] = [];
    for (let t = 0, i = 0; t < 1200; t += FRAME, i++) states.push(vad.push(i % 2 === 0 ? 0.015 : 0.004, FRAME));
    expect(states).toContain('speaking');
  });

  it('the threshold floor is 0.006', () => {
    const vad = new EnergyVad({ silenceMs: 1000 });
    feed(vad, 0.0001, 300);
    expect(feed(vad, 0.008, 300)).toContain('speaking');
  });

  it('keyboard clicks still do not add up', () => {
    const vad = new EnergyVad({ silenceMs: 1000 });
    feed(vad, 0.0001, 300);
    const states: VadState[] = [];
    for (let i = 0; i < 200; i++) states.push(vad.push(i % 7 === 0 ? 0.05 : 0.0001, FRAME));
    expect(states).not.toContain('speaking');
    expect(states[states.length - 1]).toBe('no-speech');
  });

  it('a noisy room raises the threshold', () => {
    const vad = new EnergyVad({ silenceMs: 1000 });
    feed(vad, 0.03, 300);
    const speech = feed(vad, 0.2, 600);
    expect(speech).toContain('speaking');
    const after = feed(vad, 0.03, 2000);
    expect(after).toContain('speech-end');
    expect(after[after.length - 1]).toBe('speech-end');
  });

  it('endless speech stops at maxMs', () => {
    const vad = new EnergyVad({ silenceMs: 1000 });
    feed(vad, 0.005, 300);
    let t = 300;
    let state: VadState = 'waiting';
    while (state !== 'speech-end' && t < 40000) {
      t += FRAME;
      state = vad.push(0.1, FRAME);
    }
    expect(state).toBe('speech-end');
    expect(t).toBe(30000);
  });

  it('end states are sticky', () => {
    const vad = new EnergyVad({ silenceMs: 1000, noSpeechMs: 500 });
    feed(vad, 0.005, 600);
    expect(vad.push(0.5, FRAME)).toBe('no-speech');
  });
});
