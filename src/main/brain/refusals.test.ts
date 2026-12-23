import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../../shared/types';
import { eventMessage } from './conversation';
import { WORDS } from '../personality';
import { asksForAction, claimsToAct, namesNothing, refusesToAct, requestAlone, withoutRefusals, withoutRefusalSentences, worthSecondTry } from './refusals';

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
    'Открывай Steam', 'запускай калькулятор', 'ну открой!', 'он не открылся, открывай',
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

describe('claimsToAct', () => {
  it.each([
    '[neutral] Opening it now.', '[annoyed] Fiiiine. Opening Steam.', "[annoyed] It's open, dummy.", '[neutral] Launched.', '[annoyed] Opened, baka.',
    "[annoyed] Here. Calculator's open, now stop throwing chores at me.", '[neutral] Fine, I\u2019ve opened it.', '[neutral] Steam is running, dummy.',
  ])('a claim: %s', (reply) => expect(claimsToAct(reply)).toBe(true));

  it.each([
    '[neutral] Napping. You?', '[annoyed] You opened Steam again, baka.', "[annoyed] You're always opening games at night.", "[sad] It didn't open, nya.",
    "[neutral] I'm open to fish, obviously.", '[annoyed] Are you running from your homework?', "[sad] It's not open yet.",
  ])('not a claim: %s', (reply) => expect(claimsToAct(reply)).toBe(false));
});

describe('worthSecondTry', () => {
  it.each(Object.entries(WORDS))('the words %s says while a tool is at work, without a tool: nothing happened', (_id, w) => {
    expect(worthSecondTry('открой блокнот', w.onIt)).toBe(true);
    expect(worthSecondTry('Поставь таймер на 10 минут', `Nya. ${w.onIt.replace(/[.!]$/, ',')} chosen one.`)).toBe(true);
    expect(worthSecondTry('как дела?', w.onIt)).toBe(false);
    expect(worthSecondTry('выключи компьютер', w.onIt)).toBe(false); // there is no tool for it
  });

  it.each([
    ['Включи музыку', 'The song of shadows awakens.'], ['открой ютуб', 'The portal has opened.'], ['открой блокнот', 'The book of empty pages opens.'],
  ])('a grand claim counts as well: %s -> %s', (user, reply) => expect(worthSecondTry(user, reply)).toBe(true));
  it('but not in small talk', () => {
    expect(worthSecondTry('как прошёл день?', 'The portal has opened.')).toBe(false);
  });
});

describe('namesNothing', () => {
  it.each(['ну открой!', 'открывай', 'Открой его, пожалуйста', 'он не открылся, открывай', 'давай запускай уже', 'открой ещё раз', 'just open it', 'Mochi, open it please'])(
    'a request without its object: %s', (text) => expect(namesNothing(text)).toBe(true));
  it.each(['открой стим', 'ну открой блокнот', 'открой его папку', 'следующий трек', 'открой это видео', 'open it in Chrome', 'как дела?', 'почему?'])(
    'names something or is no request: %s', (text) => expect(namesNothing(text)).toBe(false));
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

  it('a claim without a tool call is hidden, however the request was worded', () => {
    const history = [...said('Давай дискорд', '[annoyed] Tch. Opening Discord.'), ...said('Мне бы блокнот', "[happy] It's open, nya.")];
    expect(withoutRefusals([...history, now('открой калькулятор')])).toEqual([now('открой калькулятор')]);
  });

  it('a request without its object still sees what was asked for, but not the answers', () => {
    const history = [
      ...said('привет', '[neutral] Hmph.'), ...said('Открой Steam', "[annoyed] I can't open apps."), ...said('ну открой!', '[annoyed] Opening it now.'),
    ];
    expect(withoutRefusals([...history, now('открывай!')])).toEqual([...said('привет', '[neutral] Hmph.'), now('Открой Steam'), now('открывай!')]);
  });

  it('a request without its object right after a carried-out one sees that exchange as it was', () => {
    const history = [...said('Открой Steam', '[annoyed] No.'), ...did('Открой Discord', 'open_app', '[neutral] Fine.')];
    expect(withoutRefusals([...history, now('открой ещё раз')])).toEqual([...history.slice(2), now('открой ещё раз')]);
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

describe('requestAlone', () => {
  const sys: ChatMessage = { role: 'system', content: 'SYS' };
  it('leaves only the system prompt and the request', () =>
    expect(requestAlone([sys, ...said('как дела?', '[neutral] Napping.'), now('открой блокнот')])).toEqual([sys, now('открой блокнот')]));

  it('a request without its object takes the one that names it along', () =>
    expect(requestAlone([sys, ...said('привет', '[neutral] Hmph.'), now('Открой Steam'), now('ну открой!')])).toEqual([sys, now('Открой Steam'), now('ну открой!')]));
});
