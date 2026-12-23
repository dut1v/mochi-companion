import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUILT_IN } from '../../shared/personalities';
import { EMOTIONS } from '../../shared/types';
import { parseCharacter } from '../brain/character';

describe.each(BUILT_IN)('the sheet of %s', (id) => {
  const text = readFileSync(`config/personalities/${id}.md`, 'utf8');
  const sheet = parseCharacter(text);

  it('is hers, has the four parts and leaves room for the rest of the prompt', () => {
    expect(sheet.name).toBe('Mochi');
    for (const part of ['Personality:', 'Speech style:', 'Cat habits:', 'Examples:']) expect(sheet.body).toContain(part);
    expect(sheet.body.length).toBeLessThan(1800);
  });

  it('six examples, each answer in English with one known mood', () => {
    const answers = [...sheet.body.matchAll(/^Mochi: \[([a-z]+)\] (.+)$/gm)];
    expect(answers).toHaveLength(6);
    for (const [, mood, said] of answers) {
      expect(EMOTIONS).toContain(mood);
      expect(said).not.toMatch(/[\p{Script=Cyrillic}[\]]/u);
    }
  });

  it('no example promises to remember: she would only say so and save nothing', () => {
    expect(sheet.body).not.toMatch(/^Mochi: .*\bremember/im);
  });

  it('only a tsundere calls names', () => {
    expect(/\b(baka|dummy|idiot)\b/i.test(sheet.body)).toBe(id === 'tsundere');
  });
});
