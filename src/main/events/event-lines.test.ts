import { describe, expect, it } from 'vitest';
import { fillLine, LinePicker } from './event-lines';

describe('fillLine', () => {
  const l = (text: string) => ({ emotion: 'neutral' as const, text });
  it('fills placeholders and refuses missing ones', () => {
    expect(fillLine(l('{app} again?'), { kind: 'app-start', app: 'steam.exe' })).toEqual(l('steam again?'));
    expect(fillLine(l('{app}?'), { kind: 'back', awayMs: 1 })).toBeNull();
    expect(fillLine(l('{minutes} min'), { kind: 'back', awayMs: 1_230_000 })).toEqual(l('21 min'));
    expect(fillLine(l('{minutes} min'), { kind: 'quiet-end', ms: 600_000 })).toEqual(l('10 min'));
    expect(fillLine(l('{hours} h'), { kind: 'long-session', hours: 3 })).toEqual(l('3 h'));
    expect(fillLine(l('{hours} h'), { kind: 'late-night' })).toBeNull();
    expect(fillLine(l('no placeholders'), { kind: 'late-night' })).toEqual(l('no placeholders'));
  });
  it('cuts a long file name to 40 characters plus an ellipsis', () => {
    const file = 'a'.repeat(50);
    expect(fillLine(l('{file}'), { kind: 'download-done', file })).toEqual(l('a'.repeat(40) + '…'));
    expect(fillLine(l('{file}'), { kind: 'download-done', file: 'b'.repeat(40) })).toEqual(l('b'.repeat(40)));
  });
});

describe('LinePicker', () => {
  const lines = {
    back: ['[happy] one', 'two'],
  };
  it('does not repeat itself', () => {
    const p = new LinePicker(() => lines, () => 0);
    const e = { kind: 'back' as const, awayMs: 1 };
    expect([p.pick(e)?.text, p.pick(e)?.text, p.pick(e)?.text]).toEqual(['one', 'two', 'one']);
  });
  it('a single line may repeat', () => {
    const p = new LinePicker(() => ({ back: [lines.back[0]] }), () => 0);
    const e = { kind: 'back' as const, awayMs: 1 };
    expect([p.pick(e)?.text, p.pick(e)?.text]).toEqual(['one', 'one']);
  });
  it('skips lines that cannot be filled', () => {
    const p = new LinePicker(
      () => ({ back: ['{app}?', 'ok'] }),
      () => 0,
    );
    expect(p.pick({ kind: 'back', awayMs: 1 })?.text).toBe('ok');
    expect(p.pick({ kind: 'back', awayMs: 1 })?.text).toBe('ok');
  });
  it('returns null when nothing is usable', () => {
    const p = new LinePicker(() => ({ back: ['{app}?'] }), () => 0);
    expect(p.pick({ kind: 'back', awayMs: 1 })).toBeNull();
    expect(p.pick({ kind: 'late-night' })).toBeNull();
  });
  it('tracks the last text per kind', () => {
    const p = new LinePicker(
      () => ({ ...lines, 'late-night': ['one', 'zzz'] }),
      () => 0,
    );
    expect(p.pick({ kind: 'back', awayMs: 1 })?.text).toBe('one');
    expect(p.pick({ kind: 'late-night' })?.text).toBe('one');
  });
  it('speaks the lines of who she is now, with their mood', () => {
    let now = lines;
    const p = new LinePicker(() => now, () => 0);
    expect(p.pick({ kind: 'back', awayMs: 1 })).toEqual({ emotion: 'happy', text: 'one' });
    now = { back: ['[sad] other'] };
    expect(p.pick({ kind: 'back', awayMs: 1 })).toEqual({ emotion: 'sad', text: 'other' });
  });
});
