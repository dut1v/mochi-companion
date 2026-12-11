import { describe, expect, it } from 'vitest';
import { EmotionStreamParser, type ParsedPiece } from './emotion';

const run = (chunks: string[]) => {
  const p = new EmotionStreamParser();
  return [...chunks.flatMap((c) => p.push(c)), ...p.end()];
};
const text = (r: ParsedPiece[]) =>
  r
    .filter((x) => x.type === 'text')
    .map((x) => (x as any).delta)
    .join('');
const emos = (r: ParsedPiece[]) => r.filter((x) => x.type === 'emotion');

describe('EmotionStreamParser', () => {
  it('parses a leading tag', () => {
    const r = run(['[annoyed] Hmph. Fine.']);
    expect(r[0]).toEqual({ type: 'emotion', emotion: 'annoyed' });
    expect(text(r)).toBe('Hmph. Fine.');
  });
  it('handles a tag split across chunks', () => {
    const r = run(['[emb', 'arrassed', ']  N-not', ' really!']);
    expect(emos(r)).toEqual([{ type: 'emotion', emotion: 'embarrassed' }]);
    expect(text(r)).toBe('N-not really!');
  });
  it('falls back to neutral without a tag', () => {
    const r = run(['Hello there.']);
    expect(emos(r)).toEqual([{ type: 'emotion', emotion: 'neutral' }]);
    expect(text(r)).toBe('Hello there.');
  });
  it('drops an unknown tag', () => {
    const r = run(['[smirks] Whatever.']);
    expect(emos(r)).toEqual([{ type: 'emotion', emotion: 'neutral' }]);
    expect(text(r)).toBe('Whatever.');
  });
  it('treats an unclosed bracket as text', () => {
    const s = '[this is a very long thought without end';
    expect(text(run([s]))).toBe(s);
  });
  it('is case-insensitive', () =>
    expect(emos(run(['[HAPPY] Yay']))[0]).toEqual({ type: 'emotion', emotion: 'happy' }));
  it('emits neutral for an empty reply', () =>
    expect(run([])).toEqual([{ type: 'emotion', emotion: 'neutral' }]));
  it('emits exactly one emotion', () => {
    const r = run(['[happy] Hi [sad] bye']);
    expect(emos(r)).toHaveLength(1);
    expect(text(r)).toBe('Hi [sad] bye');
  });

  it('trims whitespace after the tag across chunk boundaries', () => {
    const r = run(['[happy]', '  Hi']);
    expect(text(r)).toBe('Hi');
    expect(r[0]).toEqual({ type: 'emotion', emotion: 'happy' });
  });
  it('flushes an unfinished short tag at end as neutral text', () => {
    const r = run(['[hmm']);
    expect(r[0]).toEqual({ type: 'emotion', emotion: 'neutral' });
    expect(emos(r)).toHaveLength(1);
    expect(text(r)).toBe('[hmm');
  });
  it('emits only neutral for a whitespace-only reply', () => {
    expect(run(['   ', '\n'])).toEqual([{ type: 'emotion', emotion: 'neutral' }]);
  });
  it('never emits empty text deltas', () => {
    const r = run(['  ', '[happy]', '  ', 'Hi', '', ' there']);
    for (const x of r) if (x.type === 'text') expect(x.delta).not.toBe('');
    expect(text(r)).toBe('Hi there');
  });
  it('passes text after an overlong unclosed bracket through', () => {
    const s = '[this is a very long thought without end';
    const r = run([s, ' more']);
    expect(emos(r)).toEqual([{ type: 'emotion', emotion: 'neutral' }]);
    expect(text(r)).toBe(s + ' more');
  });
});
