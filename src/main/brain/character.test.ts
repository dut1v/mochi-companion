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
  it('the real character file is valid', () =>
    expect(parseCharacter(readFileSync('config/character.md', 'utf8')).name).toBe('Mochi'));
});
