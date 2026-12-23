import { daysBetween, type DiaryStore } from './diary-store';

export interface Fact {
  /** For the model, in plain words. */
  note: string;
  /** The same in her own words, for a page the model could not write. */
  line: string;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
/** A game below this is a look, not an evening. */
export const GAME_MIN_MS = 10 * MIN;
const PC_MIN_MS = 30 * MIN;
const SILENCE_MIN_MS = 2 * HOUR;
const AWAY_MIN_DAYS = 2;
/** More than this and the page turns into a report. */
const MAX_FACTS = 3;

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** '45 minutes', '1 hour', '3 hours 40 minutes': rounded to 5 minutes below an hour, to 10 above. */
export function span(ms: number): string {
  const step = ms < HOUR ? 5 : 10;
  const minutes = Math.max(step, Math.round(ms / MIN / step) * step);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h > 0 ? plural(h, 'hour') : '', m > 0 ? plural(m, 'minute') : ''].filter((s) => s !== '').join(' ');
}

/** What the day's page is about: counted here, so the model has nothing to calculate. [] = not worth a page. */
export function dayFacts(day: string, store: Pick<DiaryStore, 'days' | 'pages' | 'firstSeen'>): Fact[] {
  const t = store.days().get(day);
  if (!t) return [];
  const pages = store.pages();
  const earlier = [...new Set([...[...store.days()].filter(([k, d]) => k < day && d.activeMs > 0).map(([k]) => k), ...pages.map((p) => p.day).filter((d) => d < day)])].sort();
  const facts: Fact[] = [];

  const last = earlier.at(-1);
  const away = last === undefined ? 0 : daysBetween(last, day) - 1;
  if (away >= AWAY_MIN_DAYS) {
    facts.push({
      note: `My human came back. I had not seen them for ${plural(away, 'day')}.`,
      line: `They came back after ${plural(away, 'day')}. I did not count the days. Fine, I counted them.`
    });
  }

  const games = Object.entries(t.games).filter(([, ms]) => ms >= GAME_MIN_MS).sort((a, b) => b[1] - a[1]);
  const isNew = new Map(games.map(([name]) => [name, store.firstSeen(name, day) === day && earlier.length > 0]));
  const playedOn = (name: string, back: number): boolean =>
    [...store.days()].some(([k, d]) => daysBetween(k, day) === back && (d.games[name] ?? 0) >= GAME_MIN_MS);
  const gameTail = (name: string): string => {
    if (isNew.get(name)) return ' I have never written about this game before.';
    let row = 1;
    while (playedOn(name, row)) row++;
    if (row >= 3) return ` It was day ${row} of this game in a row.`;
    const week = [0, 1, 2, 3, 4, 5, 6].filter((back) => playedOn(name, back)).length;
    return week >= 2 ? ` It was day ${week} of this game in a week.` : '';
  };
  const [main, second] = games;
  if (main) {
    const [name, ms] = main;
    facts.push({
      note: `My human played ${name} for ${span(ms)}.${gameTail(name)}`,
      line: `They played ${name} for ${span(ms)}. I watched a little. Only because the light was pretty.`
    });
  }
  if (t.outfit !== null) {
    facts.push({
      note: `My human picked an outfit for me and I wore it: "${t.outfit}".`,
      line: `They picked "${t.outfit}" for me to wear. It is not cute. I looked in the mirror only to be sure.`
    });
  }
  if (t.pets + t.pokes > 0) {
    const did = [t.pets > 0 ? `petted me ${plural(t.pets, 'time')}` : '', t.pokes > 0 ? `poked me ${plural(t.pokes, 'time')}` : ''].filter((s) => s !== '').join(' and ');
    facts.push({ note: `My human ${did}.`, line: `They ${did}. I complained, of course. Somebody has to.` });
  }
  if (t.lateUntil !== null) {
    facts.push({
      note: `My human was still at the computer at ${t.lateUntil} at night.`,
      line: `They were still up at ${t.lateUntil} at night. I stayed awake too, but that means nothing.`
    });
  }
  if (t.chats > 0) {
    facts.push({ note: `My human talked with me ${plural(t.chats, 'time')}.`, line: `They talked with me ${plural(t.chats, 'time')}. I remember all of it, which is annoying.` });
  }
  if (second) {
    const [name, ms] = second;
    facts.push({ note: `My human also played ${name} for ${span(ms)}.`, line: `They also played ${name} for ${span(ms)}.` });
  }
  if (!main && t.activeMs >= PC_MIN_MS) {
    facts.push({
      note: `My human was at the computer for ${span(t.activeMs)} and played no games.`,
      line: `They sat at the computer for ${span(t.activeMs)} and played nothing. I kept them company from the corner of the screen.`
    });
  }
  // Silence is told only when there is little else: a page about nothing but silence sounds like a reproach.
  if (facts.length === 1 && t.chats === 0 && t.pets + t.pokes === 0 && t.activeMs >= SILENCE_MIN_MS) {
    facts.push({ note: 'My human was busy and we did not talk.', line: 'We did not talk. I was busy too, with important cat things.' });
  }
  if (facts.length === 0) return [];
  const told = facts.slice(0, MAX_FACTS);
  if (pages.length > 0) return told;
  return [{ note: 'This is the first page of my new diary.', line: 'This is a new diary, and nobody is allowed to read it.' }, ...told];
}
