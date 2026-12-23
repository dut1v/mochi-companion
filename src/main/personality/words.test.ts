import { describe, expect, it } from 'vitest';
import { BUILT_IN } from '../../shared/personalities';
import { EMOTIONS } from '../../shared/types';
import { EVENT_KINDS, type EventKind } from '../events/types';
import { WORDS, wordsOf } from './index';
import { PLAIN } from './words';

const PLACES: Partial<Record<EventKind, string>> = { 'app-focus': 'app', 'app-start': 'app', 'app-exit': 'app', back: 'minutes', 'quiet-end': 'minutes', 'long-session': 'hours', 'download-done': 'file' };
/** What a notice may fill in, and must: the user needs the key or the text of the reminder. */
const FILLED: Record<string, string[]> = { earsReady: ['key'], keySet: ['key'], keyKept: ['key'], timer: ['label'], reminder: ['text'], missed: ['time'], keyTaken: ['key'], keyUnsaved: ['key'], keyBusy: ['key', 'kept'], keyBusyNone: ['key'], keyFallback: ['key', 'used'] };
const places = (s: string): string[] => [...s.matchAll(/\{([a-z]+)\}/g)].map((m) => m[1]!).sort();

describe.each(BUILT_IN)('the ready-made words of %s', (id) => {
  const w = WORDS[id];
  const events = Object.values(w.events).flat();
  const notices = Object.values({ ...PLAIN, ...w.notices });
  const spoken = [...events, ...notices];

  it('at least two lines for everything she notices, three for touches', () => {
    for (const kind of EVENT_KINDS) expect(new Set(w.events[kind]).size, kind).toBeGreaterThanOrEqual(kind === 'pet' || kind === 'poke' ? 3 : 2);
  });

  it('every line starts with a mood she can show and says something', () => {
    for (const line of spoken) {
      const m = /^\[([a-z]+)\] \S/.exec(line);
      expect(m, line).not.toBeNull();
      expect(EMOTIONS, line).toContain(m![1]);
    }
  });

  it('a line about something names only what that event knows, a notice exactly what it has to', () => {
    for (const kind of EVENT_KINDS) for (const line of w.events[kind]) for (const p of places(line)) expect(p, line).toBe(PLACES[kind]);
    for (const [key, line] of Object.entries({ ...PLAIN, ...w.notices })) expect(places(line), `${key}: ${line}`).toEqual((FILLED[key] ?? []).sort());
  });

  it('short enough for her bubble, in English, no lists, no emoji', () => {
    for (const line of [...spoken, ...Object.values(w.menu)]) {
      expect(line.length, line).toBeLessThanOrEqual(130);
      expect(line).toMatch(/^[\p{Script=Latin}\p{Script=Common}]+$/u);
      expect(line).not.toMatch(/[\n*]|\p{Extended_Pictographic}/u);
    }
    for (const line of Object.values(w.menu)) expect(line.length, line).toBeLessThanOrEqual(34); // one line at the top of the menu
  });

  it('only a tsundere calls names', () => {
    const all = [...spoken, ...Object.values(w.menu), w.onIt, ...w.diary.closings, ...Object.values(w.diary.asides)].join(' ');
    expect(/\b(baka|dummy|idiot)\b/i.test(all)).toBe(id === 'tsundere');
  });

  it('her diary never speaks to the user or calls them he or she', () => {
    for (const line of [...w.diary.closings, ...Object.values(w.diary.asides)]) {
      expect(line).not.toMatch(/\b(you|your|he|him|his|she|her)\b/i);
      expect(line).toMatch(/[.!?]$/);
    }
    expect(w.diary.closings.length).toBeGreaterThanOrEqual(3);
    expect(w.diary.angles.length).toBeGreaterThanOrEqual(6);
  });
});

describe('the words in use', () => {
  it('no line is shared by two personalities', () => {
    const all = BUILT_IN.flatMap((id) => [...Object.values(WORDS[id].events).flat(), ...Object.values(WORDS[id].notices), ...Object.values(WORDS[id].menu)]);
    expect(all.filter((l, i) => all.indexOf(l) !== i)).toEqual([]);
  });

  it("the user's own character keeps the lines she always had", () => {
    expect(wordsOf('own')).toBe(WORDS.tsundere);
    expect(wordsOf('kuudere')).toBe(WORDS.kuudere);
  });
});
