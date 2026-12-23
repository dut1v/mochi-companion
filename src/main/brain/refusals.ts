// The local model copies itself: after two "I can't open apps" in the chat it refuses almost every next request,
// although the tools work, and no rule in the system prompt outweighs that. After "Opening it" without a tool call it
// keeps claiming things it never did. So it is not shown such exchanges again.
import type { ChatMessage } from '../../shared/types';
import { WORDS } from '../personality';

/** Start of the marked "user" message for something that happened on the PC (see eventMessage). */
export const EVENT_MARK = '[Something happened on the PC';
/** The note her hello answers, at the beginning of a chat. */
export const HELLO_NOTE = 'The user is here and looks at you.';
const isHello = (m: ChatMessage): boolean => m.content.startsWith(EVENT_MARK) && m.content.includes(HELLO_NOTE);

const POLITE =
  /^(?:(?:эй|слушай|слушайте|мочи|ну|окей|ок|пожалуйста|а|и|можешь|сможешь|mochi|hey|ok|okay|just|please|can you|could you|will you)(?!\p{L})[\s,!.]*)+/u;
const RU_START =
  /^(?:включ|выключ|найди|найти|поищ|ищи|загугл|погугл|постав|засек|напомн|запомн|не забудь|громк|громч|тише|пауз|следующ|предыдущ|переключ|сделай (?:громк|громч|звук|тише|потише|погромче))/u;
/** Speech recognition turns "Открой" into "Открою" or "Откроет". */
const RU_OPEN = /(?<!\p{L})(?:откро(?:й|йте|ю|ет|ешь|ем|ете|ют)|откры(?:ть|вай|вайте)|запусти|запустите|запустить|запущу|запустит|запускай|запускайте)(?!\p{L})/u;
const EN_START =
  /^(?:open|launch|start|run|search|google|look up|find|play|pause|skip|set|remind|remember(?! when)|turn (?:up|down|on|off)|mute|close|shut down)\b/;

const ACT = '(?:do|open|start|launch|run|search|set|play|press|click|control)';
const REFUSALS = [
  // "I can't open…", "I won't do…", "I don't open…", "I can't even do…"
  new RegExp(`\\bI\\s+(?:\\w+\\s+)?(?:can'?t|cannot|won'?t|don'?t|will not|do not|shall not)\\s+(?:\\w+\\s+)?${ACT}\\b`, 'i'),
  new RegExp(`\\bI(?:'m| am)\\s+not\\s+(?:going\\s+to\\s+)?(?:${ACT}|opening|doing|launching|starting)\\b`, 'i'),
  /(?:^|[.!?\]]\s*)(?:can't|cannot|won't|not)\s+(?:open|opening|do it|doing|launch|launching)\b/i,
  /\b(?:do|open|click|start|launch|find|look)\s+(?:(?:it|that|them|up)\s+)*yourself\b/i,
];

const CLAIMS = [
  // "Opening it now.", "Yay, opening it", "Opened, baka.", "I've opened it", "Already opened it"; not "You opened…", "Not opening…"
  /(?:(?:^|[.!?\]]\s*)(?:[\w']+(?:\s[\w']+)?,\s*)?|\bI(?:'m|'ve| am| have)?\s+|\balready\s+)(?:opening|launching|opened|launched)\b/i,
  // "It's open", "Calculator's open", "Steam is running"
  /\w(?:'s|\s+is)\s+(?:now\s+|already\s+)?(?:open|opened|running|launched)\b(?!\s+to\b)/i,
  /(?:^|[.!?\]]\s*)done[,.!]/i,
];

const plain = (text: string): string => ` ${text.toLowerCase().replace(/[^a-z]+/g, ' ').trim()} `;
/** What each of her personalities says while a tool is at work: said without a tool, nothing is happening. */
const ON_IT = [' on it ', ...Object.values(WORDS).map((w) => plain(w.onIt))];
/** Words that promise the thing, or say it has happened ("The portal has opened"): only an answer to a request makes them so. */
const PROMISES = [
  /\b(?:I'?ll|I (?:will|shall)|let me)\s+(?:\w+\s+)?(?:remember|remind|open|launch|start|search|look|find|play|pause|skip|set|turn|check)\b/i,
  /\b(?:opening|launching|starting|searching|looking (?:it |that )?up|playing|turning|setting)\b/i,
  /\b(?:open(?:s|ed)|awakens?|awakened|begins?|begun|summon(?:s|ed|ing)|appears?|granted|plays|starts|started|is set|ready)\b/i,
];
/** Such answers are short; a long one is talk (a story, an explanation) and may use any of those words. */
const PROMISE_MAX = 200;
/** Requests that can mean nothing but a tool, and one that does no harm when it was not meant. */
const SURE =
  /^(?:постав|засек|запомн|напомн\p{L}*(?!\p{L})(?![\s,]+(?:мне[\s,]+)?(?:кто|что|как|какой|почему|зачем|где|когда)(?!\p{L}))|не забудь|громк|громч|тише|пауз|следующ|предыдущ|переключ|сделай (?:громк|громч|звук|тише|потише|погромче)|set (?:an? |the )?(?:timer|alarm|reminder|volume)|remember|mute|pause|skip|remind me (?!who|what|why|how|where|when)|(?:open|launch) (?!up\b|your|the door|my heart))/u;
/** "Открой" about something that is no program or site. */
const FIGURATIVE = /(?<!\p{L})(?:секрет|тайн|душ|сердц|глаз|рот|рта|дверь)/u;
/** Is it certainly a request for a tool? "Play with me" and "найди себе занятие" only look like one. */
export function isSureRequest(text: string): boolean {
  const t = text.trim().toLowerCase().replace(POLITE, '');
  return SURE.test(t) || (RU_OPEN.test(t) && !FIGURATIVE.test(t));
}

const OPEN_WORD = /^(?:open|launch|start|run|(?:открыл|запустил)\p{L}*)$/u;
const FILLER = new Set(
  ('ну да же уже давай давайте его её ее их это эту этот он она оно они не ещё еще раз снова опять пожалуйста мне я ты так а и то там тут сейчас ' +
    'быстро тогда всё все наконец можешь сможешь сказал сказала говорю просил просила мочи слушай эй ок окей приложение программу ' +
    'just it please mochi now then again the app that this hey ok okay so can could will you and go ahead already well i said').split(' '),
);

const SUMMARY_REFUSALS = [
  // "Mochi said she cannot open…", "she couldn't even do…"
  new RegExp(
    `\\b(?:Mochi|she)\\s+(?:\\w+\\s+){0,3}(?:can'?t|cannot|could(?:n't| not)|won'?t|would(?:n't| not)|(?:is|was)\\s+(?:unable|not able)\\s+to)\\s+(?:\\w+\\s+){0,2}${ACT}\\b`,
    'i',
  ),
  /\bMochi\s+(?:\w+\s+){0,3}(?:refus|declin)\w*/i,
];

/** Does the user's message ask for something only a tool can do? */
export function asksForAction(text: string): boolean {
  const t = text.trim().toLowerCase().replace(POLITE, '');
  return RU_OPEN.test(t) || RU_START.test(t) || EN_START.test(t);
}

/** Does her reply (always in English) refuse to act? */
export function refusesToAct(reply: string): boolean {
  const t = reply.replace(/\u2019/g, "'");
  return REFUSALS.some((r) => r.test(t));
}

/** Does her reply say that something is being opened or is open? Without a tool call that is not true. */
export function claimsToAct(reply: string): boolean {
  const t = reply.replace(/\u2019/g, "'");
  return CLAIMS.some((r) => r.test(t));
}

/** Switching off and closing have no tool: there her "no" is the right answer. */
const NO_TOOL_START = /^(?:выключ|close|shut down|turn off)/;

/**
 * An answer without a tool call that should be checked: she claims to act, or a request she can carry out got only words.
 * After any talk before a request the model tends to go on talking ("Noted, you love tea."), each personality in its own way.
 */
export function worthSecondTry(user: string, reply: string): boolean {
  if (claimsToAct(reply)) return true;
  const asked = user.trim().toLowerCase().replace(POLITE, '');
  if (!asksForAction(user) || NO_TOOL_START.test(asked)) return false;
  if (refusesToAct(reply)) return true;
  const said = plain(reply);
  if (reply.length <= PROMISE_MAX && (ON_IT.some((p) => said.includes(p)) || PROMISES.some((p) => p.test(reply.replace(/\u2019/g, "'"))))) return true;
  if (reply.trim().endsWith('?')) return false; // a question back is a fair answer
  return isSureRequest(user);
}

/** A request that does not say what to open ("ну открой!"): it only makes sense together with the one before it. */
export function namesNothing(text: string): boolean {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return asksForAction(text) && words.every((w) => FILLER.has(w) || OPEN_WORD.test(w) || RU_OPEN.test(w));
}

/** A summary of earlier chats without the sentences that say Mochi cannot or will not act; '' when nothing is left. */
export function withoutRefusalSentences(summary: string): string {
  return summary
    .replace(/\u2019/g, "'")
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !SUMMARY_REFUSALS.some((r) => r.test(s)))
    .join(' ');
}

/** Nothing was done: a request that ended without any tool, or a reply that refuses to act or only claims to. */
export function isRefusedExchange(user: string, reply: string, usedTool: boolean): boolean {
  if (usedTool || user.startsWith(EVENT_MARK)) return false;
  return asksForAction(user) || refusesToAct(reply) || claimsToAct(reply);
}

/**
 * The messages as the model should see them: without refused exchanges. The last user message is the current one.
 * When it is not a request itself ("why?"), the exchange right before it stays, so the model knows what it is about.
 * A sure request does not see her hello either: with a chat that began with words alone the model goes on with words.
 * When it is a request that names nothing ("ну открой!"), what the user asked for before stays, without her answer.
 */
export function withoutRefusals(messages: readonly ChatMessage[]): ChatMessage[] {
  const starts = messages.flatMap((m, i) => (m.role === 'user' ? [i] : []));
  if (starts.length < 2) return [...messages];
  const last = starts.length - 1;
  const current = messages[starts[last]].content;
  const keepLast = !asksForAction(current);
  const sure = isSureRequest(current);
  let needsObject = namesNothing(current);
  const kept: ChatMessage[][] = [];
  for (let s = last - 1; s >= 0; s--) {
    const exchange = messages.slice(starts[s], starts[s + 1]);
    const asked = exchange[0];
    if (sure && isHello(asked)) continue;
    const replies = exchange.filter((m) => m.role === 'assistant');
    const usedTool = replies.some((m) => m.toolCalls !== undefined && m.toolCalls.length > 0);
    const refused = replies.length > 0 && isRefusedExchange(asked.content, replies.map((m) => m.content).join(' '), usedTool);
    if (!refused || (keepLast && s === last - 1)) {
      kept.unshift(exchange);
      needsObject = false;
    } else if (needsObject && !namesNothing(asked.content)) {
      kept.unshift([asked]);
      needsObject = false;
    }
  }
  return [...messages.slice(0, starts[0]), ...kept.flat(), ...messages.slice(starts[last])];
}

/** Only the system prompt and the current request, with the one that names its object when it does not itself. */
export function requestAlone(messages: readonly ChatMessage[]): ChatMessage[] {
  const users = messages.filter((m) => m.role === 'user' && !m.content.startsWith(EVENT_MARK));
  const current = users[users.length - 1];
  const named = namesNothing(current.content) ? users.slice(0, -1).reverse().find((m) => !namesNothing(m.content)) : undefined;
  return [...messages.filter((m) => m.role === 'system'), ...(named ? [named] : []), current];
}
