import { describe, expect, it } from 'vitest';
import type { Words } from './words';
import { WORDS } from './index';
import { createNotices } from './notices';

const tsundere = createNotices(() => WORDS.tsundere);

describe('createNotices', () => {
  it('fills in the key and keeps the mood', () => {
    expect(tsundere.earsReady('F9')).toEqual({ emotion: 'happy', text: 'My ears work now. Press F9 and talk.' });
    expect(tsundere.keySet('F9')).toEqual({ emotion: 'happy', text: 'Fine. Press F9 when you want me to listen.' });
    expect(tsundere.keyFallback('F8', 'F9').text).toBe("Something else took F8, so I'm listening on F9 instead. You can change it in my Settings.");
  });

  it('no key at all: no key in the words', () => {
    expect(tsundere.earsReady(null).text).toBe('My ears work now.');
    expect(tsundere.keyKept(null).text).toBe('Fine, never mind.');
    expect(tsundere.keyBusy('F8', null).text).toBe('Something else took F8. Pick another one, dummy.');
    expect(tsundere.keyBusy('F8', 'F9').text).toBe("Something else took F8. I'm keeping F9.");
  });

  it('stays long enough to press a key or notice a reminder', () => {
    expect(tsundere.keyPrompt().holdMs).toBe(15000);
    expect(tsundere.keyUnsupported().holdMs).toBe(15000);
    expect(tsundere.reminder({ kind: 'reminder', text: 'call mom' }, null)).toEqual({ emotion: 'annoyed', text: 'Hey, you asked me to remind you: call mom', holdMs: 12000 });
    expect(tsundere.earsReady('F9')).not.toHaveProperty('holdMs');
  });

  it('a timer by its name, without "timer timer", and one without a name', () => {
    const timer = (text: string) => tsundere.reminder({ kind: 'timer', text }, null).text;
    expect(timer('tea timer')).toBe('Hey! Your tea timer is done.');
    expect(timer('')).toBe('Hey! Your timer is done.');
    expect(timer('Timer')).toBe('Hey! Your timer is done.');
  });

  it('a missed one says so first, in the mood of having missed it', () => {
    expect(tsundere.reminder({ kind: 'reminder', text: 'call mom' }, '14:05').text).toBe('You missed this at 14:05, dummy. Hey, you asked me to remind you: call mom');
    expect(createNotices(() => WORDS.deredere).reminder({ kind: 'timer', text: '' }, '14:05').emotion).toBe('sad');
  });

  it("the user's own words go in as they are, even if they look like a place to fill", () => {
    expect(tsundere.reminder({ kind: 'reminder', text: 'buy {key} and $& tea' }, '9:00').text).toContain('buy {key} and $& tea');
  });

  it('always in the words of who she is now', () => {
    let words: Words = WORDS.tsundere;
    const now = createNotices(() => words);
    expect(now.snooze(true).text).toBe("Fine, I'll be quiet for an hour. Don't miss me.");
    words = WORDS.kuudere;
    expect(now.snooze(true).text).toBe('One hour of silence. I look forward to it.');
    expect(now.chattiness('chatty').text).toBe('You want more of this? ...Very well.');
  });

  it('what a personality has no words for is said plainly', () => {
    expect(createNotices(() => WORDS.himedere).oldBuild().text).toBe("I couldn't update myself, so I'm running an old version. Run the setup again, please.");
  });
});
