import { describe, expect, it } from 'vitest';
import { BUILT_IN } from '../../shared/personalities';
import { WORDS } from '../personality';
import type { Fact } from './day-facts';
import { cleanPage, pageMessages, pageProblem, plainPage } from './page-text';

const fact = (note: string, line = note): Fact => ({ kind: 'pc', note, line });
const HADES = [fact('My human played Hades for 3 hours 40 minutes. It was day 3 of this game in a row.'), fact('My human petted me 2 times.')];
const GOOD = 'They petted me today and I pretended to hate it. Hades again, of course. I hope they come back tomorrow.';

describe('cleanPage', () => {
  it.each([
    ['[happy] I waited.  \n\n Fine. ', 'I waited. Fine.'],
    ['"I waited for them."', 'I waited for them.'],
    ['“I waited.” That is all “they” get.', '“I waited.” That is all “they” get.'],
    ['**Dear Diary,**\nI *really* waited.', 'Dear Diary, I really waited.'],
    ['Diary page: I waited.', 'I waited.'],
    ['<think>hm</think>I waited. 😳', 'I waited.']
  ])('%j becomes %j', (raw, text) => expect(cleanPage(raw)).toBe(text));
});

describe('pageProblem', () => {
  const problem = (extra: string, facts = HADES): string | null => pageProblem(`${GOOD} ${extra}`.trim(), facts);

  it('accepts a page that keeps to the facts', () => {
    expect(problem('')).toBeNull();
    expect(problem('Three days in a row, and 3 hours 40 minutes of it!')).toBeNull();
    expect(problem('Almost four hours. Three and a half hours, at least.')).toBeNull(); // rounding is talk, not a mistake
    expect(problem('Twice they petted me. One of us is a fool. For a second I smiled.')).toBeNull();
    expect(problem('Their third evening of it.')).toBeNull();
  });

  it('refuses numbers that are not in the facts', () => {
    expect(problem('They played for five hours.')).toBe('number 5');
    expect(problem('They petted me 12 times.')).toBe('number 12');
    expect(problem('The seventh time this week.')).toBe('number 7');
    expect(problem('They petted me twice.', [fact('My human petted me 5 times.')])).toBe('number 2');
    expect(problem('It was twenty minutes.')).toBe('number 20');
  });

  it('reads a time of day as it stands', () => {
    const late = [fact('My human was still at the computer at 1:30 at night. My human petted me 1 time.')];
    expect(problem('Still up at 1:30.', late)).toBeNull();
    expect(problem('Still up at 1:30, past one.', late)).toBeNull();
    expect(problem('Still up at 2:30.', late)).toBe('number 2');
  });

  it('refuses touches that did not happen', () => {
    const none = [fact('My human talked with me 3 times.')];
    expect(pageProblem('They talked with me and then patted my head, and I liked it far too much.', none)).toBe('touch');
    expect(pageProblem('They kept poking me and I let them, because I am generous.', HADES)).toBe('touch');
    expect(pageProblem('They talked with me. I would never ask for more than that, of course.', none)).toBeNull();
  });

  it.each([
    ['Мне было хорошо.', 'language'],
    ['我很高兴.', 'language'],
    ['I missed you.', 'speaks to the user'],
    ['He is so silly.', 'pronoun'],
    ['I like her hands.', 'pronoun']
  ])('refuses %j', (extra, why) => expect(problem(extra)).toBe(why));

  it('refuses a page that is too short or too long', () => {
    expect(pageProblem('Hmph.', HADES)).toBe('length');
    expect(pageProblem('I waited for them. '.repeat(40), HADES)).toBe('length');
  });

  it('refuses a page that was cut off in the middle', () => {
    expect(pageProblem('They played Hades and I watched all of it, although I would never', HADES)).toBe('unfinished');
  });
});

const hers = WORDS.tsundere.diary;

describe('pageMessages', () => {
  it('gives the model her secret voice and the facts, and nothing else about the user', () => {
    const [system, user] = pageMessages('2026-12-23', HADES, hers);
    expect(system.role).toBe('system');
    expect(system.content).toContain('SECRET diary');
    expect(system.content).toContain('tsundere');
    expect(pageMessages('2026-12-23', HADES, WORDS.kuudere.diary)[0].content).not.toMatch(/tsundere|prickly|proud/);
    expect(user.role).toBe('user');
    expect(user.content).toContain('- My human played Hades for 3 hours 40 minutes. It was day 3 of this game in a row.\n- My human petted me 2 times.');
  });

  it('asks for a different beginning on different days, and the same on the same day', () => {
    const start = (day: string): string => pageMessages(day, HADES, hers)[1].content;
    expect(start('2026-12-23')).toBe(start('2026-12-23'));
    expect(new Set(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map(start)).size).toBe(4);
    expect(() => start('2020-01-01')).not.toThrow();
  });
});

describe('plainPage', () => {
  it.each(BUILT_IN)('is made of the facts and passes the same check: %s', (id) => {
    const facts = [
      fact('My human was at the computer for 40 minutes and played no games.', 'They sat at the computer for 40 minutes and played nothing.')
    ];
    const text = plainPage('2026-12-23', facts, WORDS[id].diary);
    expect(text).toContain(`played nothing. ${WORDS[id].diary.asides.pc} `);
    expect(pageProblem(text, facts)).toBeNull();
  });
});
