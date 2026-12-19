// The local model copies itself: after two "I can't open apps" in the chat it refuses almost every next request,
// although the tools work, and no rule in the system prompt outweighs that. So it is not shown such exchanges again.
import type { ChatMessage } from '../../shared/types';

/** Start of the marked "user" message for something that happened on the PC (see eventMessage). */
export const EVENT_MARK = '[Something happened on the PC';

const POLITE =
  /^(?:(?:эй|слушай|слушайте|мочи|ну|окей|ок|пожалуйста|а|и|можешь|сможешь|mochi|hey|ok|okay|please|can you|could you|will you)(?!\p{L})[\s,!.]*)+/u;
const RU_START =
  /^(?:включ|выключ|найди|найти|поищ|ищи|загугл|погугл|постав|засек|напомн|запомн|не забудь|громк|громч|тише|пауз|следующ|предыдущ|переключ|сделай (?:громк|громч|звук|тише|потише|погромче))/u;
/** Speech recognition turns "Открой" into "Открою" or "Откроет". */
const RU_OPEN = /(?<!\p{L})(?:откро(?:й|йте|ю|ет|ешь|ем|ете|ют)|открыть|запусти|запустите|запустить|запущу|запустит)(?!\p{L})/u;
const EN_START =
  /^(?:open|launch|start|run|search|google|look up|find|play|pause|skip|set|remind|remember(?! when)|turn (?:up|down|on|off)|mute|close|shut down)\b/;

const ACT = '(?:do|open|start|launch|run|search|set|play|press|click|control)';
const REFUSALS = [
  // "I can't open…", "I won't do…", "I don't open…", "I can't even do…"
  new RegExp(`\\bI\\s+(?:\\w+\\s+)?(?:can'?t|cannot|won'?t|don'?t)\\s+(?:\\w+\\s+)?${ACT}\\b`, 'i'),
  new RegExp(`\\bI(?:'m| am)\\s+not\\s+(?:going\\s+to\\s+)?(?:${ACT}|opening|doing|launching|starting)\\b`, 'i'),
  /(?:^|[.!?\]]\s*)(?:can't|cannot|won't|not)\s+(?:open|opening|do it|doing|launch|launching)\b/i,
  /\b(?:do|open|click|start|launch|find|look)\s+(?:(?:it|that|them|up)\s+)*yourself\b/i,
];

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

/** A summary of earlier chats without the sentences that say Mochi cannot or will not act; '' when nothing is left. */
export function withoutRefusalSentences(summary: string): string {
  return summary
    .replace(/\u2019/g, "'")
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !SUMMARY_REFUSALS.some((r) => r.test(s)))
    .join(' ');
}

/** A request that ended without any tool, or a reply that refuses to act. */
export function isRefusedExchange(user: string, reply: string, usedTool: boolean): boolean {
  if (usedTool || user.startsWith(EVENT_MARK)) return false;
  return asksForAction(user) || refusesToAct(reply);
}

/**
 * The messages as the model should see them: without refused exchanges. The last user message is the current one.
 * When it is not a request itself ("why?"), the exchange right before it stays, so the model knows what it is about.
 */
export function withoutRefusals(messages: readonly ChatMessage[]): ChatMessage[] {
  const starts = messages.flatMap((m, i) => (m.role === 'user' ? [i] : []));
  if (starts.length < 2) return [...messages];
  const current = starts[starts.length - 1];
  const keepLast = !asksForAction(messages[current].content);
  const out = messages.slice(0, starts[0]);
  for (let s = 0; s < starts.length - 1; s++) {
    const exchange = messages.slice(starts[s], starts[s + 1]);
    const replies = exchange.filter((m) => m.role === 'assistant');
    const usedTool = replies.some((m) => m.toolCalls !== undefined && m.toolCalls.length > 0);
    const refused = replies.length > 0 && isRefusedExchange(exchange[0].content, replies.map((m) => m.content).join(' '), usedTool);
    if (!refused || (keepLast && s === starts.length - 2)) out.push(...exchange);
  }
  return [...out, ...messages.slice(current)];
}
