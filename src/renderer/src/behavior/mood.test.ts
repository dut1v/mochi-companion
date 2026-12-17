import { describe, expect, it } from 'vitest';
import type { Emotion } from '../../../shared/types';
import { ACTION_MS, type ArmPose, type EarPose, type TailMode } from './body-intent';
import { armsFor, earsFor, tailFor } from './mood';

const base = { emotion: 'neutral', listening: false, dozing: false, petting: false, poked: false, angry: false } as const;

describe('mood', () => {
  it('maps each emotion to ears and tail', () => {
    const cases: [Emotion, EarPose, TailMode][] = [
      ['neutral', 'rest', 'sway'], ['happy', 'up', 'wag'], ['annoyed', 'back', 'lash'],
      ['embarrassed', 'side', 'swish'], ['sad', 'droop', 'still'], ['surprised', 'up', 'still'], ['sleepy', 'droop', 'limp'],
    ];
    for (const [emotion, ears, tail] of cases) {
      expect(earsFor({ ...base, emotion })).toBe(ears);
      expect(tailFor({ ...base, emotion })).toBe(tail);
    }
  });
  it('listening perks the ears forward and leaves the tail to the emotion', () => {
    const m = { ...base, emotion: 'happy' as const, listening: true };
    expect(earsFor(m)).toBe('forward');
    expect(tailFor(m)).toBe('wag');
  });
  it('dozing droops the ears and lays the tail down', () => {
    const m = { ...base, emotion: 'happy' as const, dozing: true };
    expect([earsFor(m), tailFor(m)]).toEqual(['droop', 'limp']);
  });
  it('petting wins over listening and dozing', () => {
    const m = { ...base, listening: true, dozing: true, petting: true };
    expect([earsFor(m), tailFor(m)]).toEqual(['soft', 'swish']);
  });
  it('a poke wins over everything', () => {
    const m = { ...base, emotion: 'happy' as const, listening: true, petting: true, poked: true };
    expect([earsFor(m), tailFor(m)]).toEqual(['back', 'lash']);
  });
  it('maps emotions to arm poses', () => {
    const cases: [Emotion, ArmPose][] = [
      ['neutral', 'rest'], ['happy', 'rest'], ['annoyed', 'crossed'], ['embarrassed', 'clasped'],
      ['sad', 'droop'], ['surprised', 'rest'], ['sleepy', 'rest'],
    ];
    for (const [emotion, arms] of cases) expect(armsFor({ ...base, emotion })).toBe(arms);
    expect(armsFor({ ...base, emotion: 'annoyed', listening: true })).toBe('crossed');
  });
  it('arms: a first poke guards, an angry poke crosses, petting clasps, dozing rests', () => {
    expect(armsFor({ ...base, emotion: 'sad', poked: true })).toBe('guard');
    expect(armsFor({ ...base, poked: true, angry: true, petting: true })).toBe('crossed');
    expect(armsFor({ ...base, emotion: 'annoyed', petting: true })).toBe('clasped');
    expect(armsFor({ ...base, emotion: 'annoyed', dozing: true })).toBe('rest');
  });
  it('pins the action lengths', () => {
    expect(ACTION_MS).toEqual({ 'ear-twitch': 400, 'tail-flick': 600, shift: 1500, glance: 1800, stretch: 3000, flinch: 300 });
  });
});
