import { describe, expect, it } from 'vitest';
import { BUILT_IN, HELLO_OWN, PERSONALITIES, helloOf, isPersonality } from './personalities';

describe('her personalities', () => {
  it('eight of them, tsundere first', () => {
    expect(BUILT_IN).toEqual(['tsundere', 'deredere', 'kuudere', 'dandere', 'himedere', 'nemuidere', 'oneesan', 'chuunibyou']);
  });

  it("the user's own file counts as one too, anything else does not", () => {
    expect([...BUILT_IN, 'own'].every(isPersonality)).toBe(true);
    for (const v of ['yandere', '', 'toString', 'Tsundere', null, 1, ['own']]) expect(isPersonality(v)).toBe(false);
  });

  it('each says hello in her own way: the words on her card, with a mood', () => {
    expect(helloOf('kuudere')).toEqual({ emotion: 'neutral', text: 'You are back.' });
    expect(new Set(BUILT_IN.map((p) => helloOf(p).text)).size).toBe(8);
    for (const p of BUILT_IN) expect(helloOf(p).text).toBe(PERSONALITIES[p].hello.replace(/^\[[a-z]+\] /, ''));
    expect(helloOf('own').text).toBe(HELLO_OWN.replace(/^\[[a-z]+\] /, ''));
  });
});
