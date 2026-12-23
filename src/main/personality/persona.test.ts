import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Personality } from '../../shared/personalities';
import type { CharacterSheet } from '../brain/character';
import { WORDS } from './index';
import { createPersona, firstPersonality } from './persona';

function persona(start: Personality) {
  const state = { now: start, own: { name: 'Mochi', body: 'A pirate.' } as CharacterSheet };
  const p = createPersona({ current: () => state.now, sheet: (id) => (id === 'own' ? state.own : { name: 'Mochi', body: `I am ${id}` }) });
  return { state, p };
}

describe('createPersona', () => {
  it('is whoever the settings say right now', () => {
    const { state, p } = persona('tsundere');
    expect([p.sheet().body, p.words(), p.hello().text]).toEqual(['I am tsundere', WORDS.tsundere, 'Finally you show up, baka. N-not that I was waiting.']);
    state.now = 'kuudere';
    expect([p.sheet().body, p.words(), p.hello().text]).toEqual(['I am kuudere', WORDS.kuudere, 'You are back.']);
  });

  it('the key names the character of a chat: another one, or an edited own file, is another key', () => {
    const { state, p } = persona('tsundere');
    expect(p.key()).toBe('tsundere');
    state.now = 'own';
    const before = p.key();
    expect(before).toMatch(/^own:[0-9a-f]{16}$/);
    expect(p.key()).toBe(before);
    state.own = { name: 'Mochi', body: 'A polite pirate.' };
    expect(p.key()).not.toBe(before);
    expect(p.key()).toMatch(/^own:/);
  });
});

describe('firstPersonality: settings from before there were personalities', () => {
  const shipped = readFileSync('config/personalities/tsundere.md', 'utf8');

  it('nothing to decide once the settings name one, or cannot be read', () => {
    expect(firstPersonality('{"personality":"own"}', shipped)).toBeNull();
    expect(firstPersonality('{"personality":"nonsense"}', 'mine')).toBeNull();
    expect(firstPersonality('{oops', 'mine')).toBeNull();
    expect(firstPersonality(null, 'mine')).toBeNull();
  });

  it('an untouched character file: tsundere, whatever the line endings', () => {
    expect(firstPersonality('{"userName":""}', shipped)).toBe('tsundere');
    expect(firstPersonality('\uFEFF{"userName":""}', `${shipped.replace(/\r?\n/g, '\r\n')}\r\n`)).toBe('tsundere');
    expect(firstPersonality('{}', null)).toBe('tsundere');
  });

  it('a file the user changed stays in charge', () => {
    expect(firstPersonality('{}', shipped.replace('Mochi', 'Yuki'))).toBe('own');
  });
});
