import { describe, it, expect } from 'vitest';
import { eventNote } from './event-notes';

describe('eventNote', () => {
  it('notes for every kind', () => {
    expect(eventNote({ kind: 'app-start', app: 'steam.exe' })).toBe('The user just opened steam.');
    expect(eventNote({ kind: 'app-exit', app: 'Code.exe' })).toBe('The user just closed Code.');
    expect(eventNote({ kind: 'app-focus', app: 'Code.exe', title: '' })).toBe(
      'The user switched to Code and has stayed there for a while.',
    );
    expect(eventNote({ kind: 'app-focus', app: 'Code.exe', title: 'neko - main.ts' })).toBe(
      'The user switched to Code ("neko - main.ts") and has stayed there for a while.',
    );
    expect(eventNote({ kind: 'back', awayMs: 1_230_000 })).toBe(
      'The user came back to the computer after 21 minutes away.',
    );
    expect(eventNote({ kind: 'first-today' })).toBe(
      'The user just sat down at the computer for the first time today. Greet them.',
    );
    expect(eventNote({ kind: 'late-night' })).toBe('It is late at night and the user is still at the computer.');
    expect(eventNote({ kind: 'long-session', hours: 4 })).toBe(
      'The user has been at the computer for 4 hours without a break.',
    );
    expect(eventNote({ kind: 'high-load', what: 'cpu' })).toBe(
      "The computer's processor has been at full load for over a minute.",
    );
    expect(eventNote({ kind: 'high-load', what: 'ram' })).toBe('The computer is almost out of memory.');
    expect(eventNote({ kind: 'download-done', file: 'setup.exe' })).toBe('A download just finished: "setup.exe".');
    expect(eventNote({ kind: 'quiet-end', ms: 2_700_000 })).toBe(
      'The user just finished a fullscreen game or video after 45 minutes.',
    );
  });
  it('a window title is one clean line and capped at 60 characters', () => {
    expect(eventNote({ kind: 'app-focus', app: 'Code.exe', title: 'a\nb\t c\u0007d\r\n  e' })).toBe(
      'The user switched to Code ("a b cd e") and has stayed there for a while.',
    );
    expect(eventNote({ kind: 'app-focus', app: 'Code.exe', title: 'x'.repeat(100) })).toContain(
      `("${'x'.repeat(60)}…")`,
    );
    expect(eventNote({ kind: 'app-focus', app: 'Code.exe', title: ' \n\t ' })).toBe(
      'The user switched to Code and has stayed there for a while.',
    );
  });
  it('describes a peek into her diary, without a word from it', () => {
    expect(eventNote({ kind: 'diary-open' })).toBe(
      'The user just opened your secret diary and is reading it. You notice. React in one short flustered line and insist it is only research.',
    );
  });
  it('describes touches', () => {
    expect(eventNote({ kind: 'pet' })).toBe('The user is petting your head.');
    expect(eventNote({ kind: 'poke', where: 'head', count: 1 })).toBe('The user poked you on the head.');
    expect(eventNote({ kind: 'poke', where: 'body', count: 3 })).toBe(
      "The user poked you on the body. That's 3 times in a minute.",
    );
  });
});
