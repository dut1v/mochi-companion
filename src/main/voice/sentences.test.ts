import { describe, expect, it } from 'vitest';
import { MAX_SENTENCE_CHARS, SentenceSplitter } from './sentences';

const cases: Array<[string, string[], string[]]> = [
  ["Hmph. Fine, I'll help.", ['Hmph.'], ["Fine, I'll help."]],
  ['Wait... what?! No way.', ['Wait...', 'what?!'], ['No way.']],
  ['"Baka!" she said. Ok.', ['"Baka!"', 'she said.'], ['Ok.']],
  ['Use version 3.5 now. Ok', ['Use version 3.5 now.'], ['Ok']],
  ['Ask Dr. Neko. Now.', ['Ask Dr. Neko.'], ['Now.']],
  ['Line one\nLine two', ['Line one'], ['Line two']],
];

describe('SentenceSplitter', () => {
  it.each(cases)('splits %j', (input, pushed, ended) => {
    const s = new SentenceSplitter();
    expect(s.push(input)).toEqual(pushed);
    expect(s.end()).toEqual(ended);
  });

  it('handles a chunked stream', () => {
    const s = new SentenceSplitter();
    expect(s.push('Hel')).toEqual([]);
    expect(s.push('lo there. How')).toEqual(['Hello there.']);
    expect(s.push(' are you?')).toEqual([]);
    expect(s.end()).toEqual(['How are you?']);
  });

  it('cuts long text at the limit, preferring commas', () => {
    const long = Array.from({ length: 40 }, (_, i) => `word${i}`).join(', ');
    const s = new SentenceSplitter();
    const pieces = [...s.push(long), ...s.end()];
    for (const p of pieces) expect(p.length).toBeLessThanOrEqual(MAX_SENTENCE_CHARS);
    expect(pieces[0].endsWith(',')).toBe(true);
    expect(pieces.join(' ')).toBe(long);
  });

  it('returns nothing for an empty stream', () => expect(new SentenceSplitter().end()).toEqual([]));
});
