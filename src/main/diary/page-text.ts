import type { ChatMessage } from '../../shared/types';
import type { Fact } from './day-facts';
import { daysBetween } from './diary-store';

export const PAGE_MIN = 40;
export const PAGE_MAX = 600;

const SYSTEM = `You are Mochi, a tsundere catgirl who lives on the user's desktop. Out loud you are prickly and proud. This is your SECRET diary: nobody reads it, so here you admit, clumsily, that you care.
Write today's page: 2 to 4 short sentences, first person, plain English. The user is "my human" or "they", never "he", "she" or "you".
It is a diary, not a report: feelings first, facts only in passing. You are teasing, proud and secretly fond of them, never hurt.
Use ONLY the facts you are given. Never add events, touches, talks, places, people, games, numbers, weather or food that are not in the facts, and never compare with other days. If a fact has a number, keep it exactly or leave it out. Your feelings and opinions are free.
No date, no title, no emoji, no lists, no emotion tags. Do not copy the facts word for word.`;

/** One of these per day, so that two pages in a row do not sound alike. */
const ANGLES: readonly string[] = [
  'Begin with a complaint that is not really a complaint.',
  'Begin in the middle of a thought.',
  'Begin with the smallest detail in the facts.',
  'Begin by denying something nobody asked about.',
  'Begin with something you would never say out loud.',
  'End by taking back half of what you admitted.',
  'End with what you secretly hope for tomorrow.',
  'Begin with a question to yourself.',
  'End with an order to the diary to keep quiet.'
];
const CLOSINGS: readonly string[] = ['That is all. It is not important.', 'If anyone reads this, I will deny everything.', 'I hope tomorrow is like this too. Forget I wrote that.'];

const pick = (list: readonly string[], day: string): string => {
  const n = daysBetween('2026-01-01', day) % list.length;
  return list[(n + list.length) % list.length];
};

export function pageMessages(day: string, facts: readonly Fact[]): ChatMessage[] {
  return [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `Facts about today:\n${facts.map((f) => `- ${f.note}`).join('\n')}\n\n${pick(ANGLES, day)} Call them "they". Write only the page.` }
  ];
}

/** The page when the model cannot write one: the facts in her own words. */
export function plainPage(day: string, facts: readonly Fact[]): string {
  return [...facts.map((f) => f.line), pick(CLOSINGS, day)].join(' ');
}

export function cleanPage(raw: string): string {
  let s = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, ' ')
    .replace(/\[[a-z ]{1,20}\]/gi, ' ')
    .replace(/[*_#`]+/g, '')
    .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(today's |diary )?(diary|page|entry)( page| entry)?: /i, '');
  const inner = s.slice(1, -1);
  if (/^["“].*["”]$/.test(s) && !/["“”]/.test(inner)) s = inner.trim();
  return s;
}

const WORDS: Record<string, number> = {
  twice: 2, three: 3, third: 3, thrice: 3, four: 4, fourth: 4, five: 5, fifth: 5, six: 6, sixth: 6, seven: 7, seventh: 7, eight: 8, eighth: 8,
  nine: 9, ninth: 9, ten: 10, tenth: 10, eleven: 11, eleventh: 11, twelve: 12, twelfth: 12, dozen: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60
};

/** Every number in the text. "One", "two", "first" and "second" are left out: they are mostly talk ("one of us", "for a second"). */
function numbers(text: string): number[] {
  const found: number[] = [];
  for (const m of text.toLowerCase().matchAll(/\d+|[a-z]+/g)) {
    const n = /^\d/.test(m[0]) ? Number(m[0]) : WORDS[m[0]];
    if (n !== undefined) found.push(n);
  }
  return found;
}

/** Why the model's page cannot go into the diary; null = it can. */
export function pageProblem(text: string, facts: readonly Fact[]): string | null {
  if (text.length < PAGE_MIN || text.length > PAGE_MAX) return 'length';
  if (/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(text)) return 'language';
  if (!/[.!?…~]["”')]*$/.test(text)) return 'unfinished';
  const notes = facts.map((f) => f.note).join('\n');
  if (/\b(you|your|yours|yourself)\b/i.test(text)) return 'speaks to the user';
  if (/\b(he|him|his|himself|she|her|hers|herself)\b/i.test(text)) return 'pronoun';
  const allowed = new Set(numbers(notes));
  for (const m of notes.matchAll(/(\d+) hours? (\d+) minutes/g)) if (Number(m[2]) >= 30) allowed.add(Number(m[1]) + 1); // "almost four hours"
  const wrong = numbers(text).find((n) => !allowed.has(n));
  if (wrong !== undefined) return `number ${wrong}`;
  if (/\b(petting|petted|pets|pats?|patted|patting|headpats?)\b/i.test(text) && !notes.includes('petted me')) return 'touch';
  if (/\b(pok(e|es|ed|ing))\b/i.test(text) && !notes.includes('poked me')) return 'touch';
  return null;
}
