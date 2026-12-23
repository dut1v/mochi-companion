import { describe, it, expect, vi } from 'vitest';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { EVENT_KINDS } from './types';
import { parseEventLines, loadEventLines, fillLine, LinePicker } from './event-lines';

describe('parseEventLines', () => {
  it('parses lines with emotion tags', () => {
    const log = vi.fn();
    const lines = parseEventLines(
      '{"back":["[sleepy] Oh. Hi.","No tag here","[angry] Odd tag", 5],"bogus":["x"]}',
      log,
    );
    expect(lines.back).toEqual([
      { emotion: 'sleepy', text: 'Oh. Hi.' },
      { emotion: 'neutral', text: 'No tag here' },
      { emotion: 'neutral', text: '[angry] Odd tag' },
    ]);
    expect(lines).not.toHaveProperty('bogus');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('bogus'));
  });
  it('broken json gives no lines', () => {
    const log = vi.fn();
    expect(parseEventLines('{oops', log)).toEqual({});
    expect(log).toHaveBeenCalledTimes(1);
  });
  it('non-object json gives no lines', () => {
    expect(parseEventLines('[1,2]', vi.fn())).toEqual({});
  });
});

describe('loadEventLines', () => {
  it('the shipped file parses and covers every kind', () => {
    const log = vi.fn();
    const lines = loadEventLines(join(process.cwd(), 'config', 'event-lines.json'), log);
    for (const k of EVENT_KINDS) expect(lines[k]?.length).toBeGreaterThanOrEqual(2);
    expect(log).not.toHaveBeenCalled();
  });
  it('a missing file gives no lines and one log line', () => {
    const log = vi.fn();
    expect(loadEventLines(join(process.cwd(), 'config', 'nope-event-lines.json'), log)).toEqual({});
    expect(log).toHaveBeenCalledTimes(1);
  });
});

describe('shipped touch lines', () => {
  it('the shipped event-lines.json has three lines each for pet and poke and no unknown kinds', () => {
    const log = vi.fn();
    const lines = parseEventLines(readFileSync(join(process.cwd(), 'config', 'event-lines.json'), 'utf8'), log);
    expect(lines.pet).toHaveLength(3);
    expect(lines.poke).toHaveLength(3);
    expect(lines['diary-open']).toHaveLength(4);
    expect(log).not.toHaveBeenCalled();
  });
});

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
    back: [
      { emotion: 'neutral' as const, text: 'one' },
      { emotion: 'neutral' as const, text: 'two' },
    ],
  };
  it('does not repeat itself', () => {
    const p = new LinePicker(lines, () => 0);
    const e = { kind: 'back' as const, awayMs: 1 };
    expect([p.pick(e)?.text, p.pick(e)?.text, p.pick(e)?.text]).toEqual(['one', 'two', 'one']);
  });
  it('a single line may repeat', () => {
    const p = new LinePicker({ back: [lines.back[0]] }, () => 0);
    const e = { kind: 'back' as const, awayMs: 1 };
    expect([p.pick(e)?.text, p.pick(e)?.text]).toEqual(['one', 'one']);
  });
  it('skips lines that cannot be filled', () => {
    const p = new LinePicker(
      { back: [{ emotion: 'neutral', text: '{app}?' }, { emotion: 'neutral', text: 'ok' }] },
      () => 0,
    );
    expect(p.pick({ kind: 'back', awayMs: 1 })?.text).toBe('ok');
    expect(p.pick({ kind: 'back', awayMs: 1 })?.text).toBe('ok');
  });
  it('returns null when nothing is usable', () => {
    const p = new LinePicker({ back: [{ emotion: 'neutral', text: '{app}?' }] }, () => 0);
    expect(p.pick({ kind: 'back', awayMs: 1 })).toBeNull();
    expect(p.pick({ kind: 'late-night' })).toBeNull();
  });
  it('tracks the last text per kind', () => {
    const p = new LinePicker(
      { ...lines, 'late-night': [{ emotion: 'neutral', text: 'one' }, { emotion: 'neutral', text: 'zzz' }] },
      () => 0,
    );
    expect(p.pick({ kind: 'back', awayMs: 1 })?.text).toBe('one');
    expect(p.pick({ kind: 'late-night' })?.text).toBe('one');
  });
});
