import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../../shared/types';
import { eventMessage } from './conversation';
import { asksForAction, refusesToAct, withoutRefusals, withoutRefusalSentences } from './refusals';

const said = (user: string, reply: string): ChatMessage[] => [
  { role: 'user', content: user },
  { role: 'assistant', content: reply },
];
const did = (user: string, tool: string, reply: string): ChatMessage[] => [
  { role: 'user', content: user },
  { role: 'assistant', content: '', toolCalls: [{ name: tool, args: {} }] },
  { role: 'tool', toolName: tool, content: 'Done.' },
  { role: 'assistant', content: reply },
];
const now = (content: string): ChatMessage => ({ role: 'user', content });

describe('asksForAction', () => {
  it.each([
    'открой блокнот', 'Открою YouTube!', 'Откроет Spotify.', 'запусти калькулятор', 'мне нужно открыть ютуб', 'Слушай, открой стим',
    'можешь открыть блокнот?', 'найди рецепт борща', 'поставь таймер на 10 минут', 'запомни, что я люблю чай', 'следующий трек',
    'open notepad', 'Hey Mochi, open Steam', 'can you launch Discord?', 'please play some music', 'remind me at 21:00 to call mom',
  ])('a request: %s', (text) => expect(asksForAction(text)).toBe(true));

  it.each([
    'как дела?', 'привет', 'почему?', 'я устал', 'откровенно говоря, я устал', 'сегодня открытие выставки', 'I want to play all night',
    'remember when we talked about fish?', 'my new job starts on Monday', '',
  ])('not a request: %s', (text) => expect(asksForAction(text)).toBe(false));
});

describe('refusesToAct', () => {
  it.each([
    "[annoyed] Hmph. I can't open things for you, dummy. Do it yourself.", "[annoyed] Tch. I can't do that, idiot.",
    "[neutral] I don't open apps, baka.", "[annoyed] Because I can\u2019t open programs, dummy.", "[annoyed] I won't do it.",
    "[annoyed] I can't even do that, baka.", '[neutral] Just click it yourself, dummy.', '[annoyed] Not opening anything, dummy.',
  ])('a refusal: %s', (reply) => expect(refusesToAct(reply)).toBe(true));

  it.each([
    "[annoyed] You can't play all night, baka. Go to sleep.", "[annoyed] Don't start with me, dummy.", "[annoyed] Cook? I'm a cat, I can't cook.",
    '[happy] Hmph, of course you passed, I knew it all along.', "[embarrassed] I didn't do it for you, idiot!",
  ])('not a refusal: %s', (reply) => expect(refusesToAct(reply)).toBe(false));
});

describe('withoutRefusalSentences', () => {
  it.each([
    ['The user asked for Notepad. Mochi said she cannot open apps. The user likes tea.', 'The user asked for Notepad. The user likes tea.'],
    ['Mochi repeatedly refused. They talked about fish.', 'They talked about fish.'],
    ["The user was tired. Mochi said that she couldn't even open Steam.", 'The user was tired.'],
    ['Mochi cannot open apps.', ''],
  ])('cuts: %s', (text, left) => expect(withoutRefusalSentences(text)).toBe(left));

  it.each([
    'The user cannot sleep and plays Dota at night. Mochi told them to go to bed.',
    "The user couldn't open a file at work. Mochi was worried.",
    "The user's sister said she can't come on Friday.",
    'Mochi opened Steam and set a timer.',
  ])('keeps: %s', (text) => expect(withoutRefusalSentences(text)).toBe(text));
});

describe('withoutRefusals', () => {
  it('a request does not see earlier requests that ended without a tool', () => {
    const talk = said('как дела?', '[neutral] Napping.');
    const history = [...said('открой блокнот', "[annoyed] I can't open apps."), ...talk, ...said('Открой Steam', '[annoyed] Tch. Same answer.')];
    expect(withoutRefusals([...history, now('открой калькулятор')])).toEqual([...talk, now('открой калькулятор')]);
  });

  it('drops a refusal given to a question too', () => {
    const history = [...said('Почему ты не можешь?', "[annoyed] Because I can't open programs, dummy.")];
    expect(withoutRefusals([...history, now('открой блокнот')])).toEqual([now('открой блокнот')]);
  });

  it('keeps requests that were carried out, whatever she said', () => {
    const history = did('Открой Spotify', 'open_app', "[annoyed] Fine. Next time do it yourself.");
    expect(withoutRefusals([...history, now('открой блокнот')])).toEqual([...history, now('открой блокнот')]);
  });

  it('a follow-up question still sees the refusal it is about, but not older ones', () => {
    const last = said('выключи комп', "[annoyed] I can't do that, dummy.");
    const history = [...said('открой блокнот', "[annoyed] I can't open apps."), ...last];
    expect(withoutRefusals([...history, now('почему?')])).toEqual([...last, now('почему?')]);
  });

  it('keeps small talk, events and unanswered messages', () => {
    const event = said(eventMessage('The user opened Steam.'), '[annoyed] Games again?');
    const history = [...said('привет', '[neutral] Hmph.'), ...event, now('открой блокнот')];
    expect(withoutRefusals([...history, now('открой калькулятор')])).toEqual([...history, now('открой калькулятор')]);
  });

  it('keeps the system prompt and does not change its input', () => {
    const input: ChatMessage[] = [{ role: 'system', content: 'SYS' }, ...said('открой блокнот', '[annoyed] No.'), now('открой блокнот')];
    const copy = structuredClone(input);
    expect(withoutRefusals(input)).toEqual([{ role: 'system', content: 'SYS' }, now('открой блокнот')]);
    expect(input).toEqual(copy);
  });
});
