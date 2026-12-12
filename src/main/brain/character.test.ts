import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EMOTIONS } from '../../shared/types';
import { buildSystemPrompt, parseCharacter } from './character';

const sheet = { name: 'Mochi', body: 'She is grumpy.' };
const now = new Date(2026, 11, 11, 14, 5); // Friday

describe('character', () => {
  it('parses front matter and body', () =>
    expect(parseCharacter('---\nname: Mochi\n---\nShe is grumpy.\n')).toEqual(sheet));
  it('requires a name', () => expect(() => parseCharacter('No front matter')).toThrow(/name/));
  it('builds the prompt with rules, tags and time', () => {
    const p = buildSystemPrompt(sheet, { userName: '', now });
    for (const e of EMOTIONS) expect(p).toContain(`[${e}]`);
    expect(p).toContain('You are Mochi');
    expect(p).toContain('She is grumpy.');
    expect(p).toContain('Always reply in English');
    expect(p).toContain('Current local time: Friday 14:05.');
    expect(p).not.toContain('Call the user');
  });
  it('forbids Cyrillic', () =>
    expect(buildSystemPrompt(sheet, { userName: '', now })).toContain(
      '- Never write Cyrillic letters or Russian words, not even to quote the user.',
    ));
  it('adds the user name when set', () =>
    expect(buildSystemPrompt(sheet, { userName: 'Alex', now })).toContain('Call the user "Alex".'));
  it('adds what the user is doing', () => {
    const p = buildSystemPrompt(sheet, {
      userName: '',
      now,
      activity: { app: 'chrome.exe', title: 'YouTube - cats', sinceMs: 25 * 60_000 },
    });
    expect(p).toContain('The user is in chrome ("YouTube - cats") for 25 min.');
  });
  it('no activity, no line; long titles are cut', () => {
    expect(buildSystemPrompt(sheet, { userName: '', now })).not.toContain('The user is in');
    expect(buildSystemPrompt(sheet, { userName: '', now, activity: null })).not.toContain('The user is in');
    const p = buildSystemPrompt(sheet, {
      userName: '',
      now,
      activity: { app: 'Code.exe', title: 'x'.repeat(100), sinceMs: 59_999 },
    });
    expect(p).toContain(`The user is in Code ("${'x'.repeat(60)}…") for 0 min.`);
  });
  it('a title with newlines and control characters is one line', () => {
    const p = buildSystemPrompt(sheet, {
      userName: '',
      now,
      activity: { app: 'Code.exe', title: 'a\nb\t c\u0007d', sinceMs: 120_000 },
    });
    expect(p).toContain('The user is in Code ("a b cd") for 2 min.');
  });
  it('an empty title is left out', () =>
    expect(
      buildSystemPrompt(sheet, { userName: '', now, activity: { app: 'Code.exe', title: '', sinceMs: 120_000 } }),
    ).toContain('The user is in Code for 2 min.'));
  it('talks about the bubble, not about speaking aloud', () => {
    const p = buildSystemPrompt(sheet, { userName: '', now });
    expect(p).toContain('Your words appear in a small speech bubble: no emoji, no markdown, no lists.');
    expect(p).not.toContain('spoken aloud');
  });
  it('the real character file is valid', () =>
    expect(parseCharacter(readFileSync('config/character.md', 'utf8')).name).toBe('Mochi'));
});
