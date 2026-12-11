import { describe, expect, it } from 'vitest';
import { speakableText } from './speakable';

const cases: Array<[string, string]> = [
  ['[happy] Fine.', 'Fine.'],
  ['Fine, *swishes tail* whatever.', 'Fine, whatever.'],
  ['Привет, dummy!', 'dummy!'],
  ['You said "Привет" again.', 'You said again.'],
  ['Good job, nya~', 'Good job, nyah'],
  ['Nyaaa~! Hmph.', 'Nyah! Hmph.'],
  ['Nice 😺 job ✨', 'Nice job'],
  ['**Bold** and `code`', 'Bold and code'],
  ['...Okay, maybe.', 'Okay, maybe.'],
  ['It costs 5% & more.', 'It costs 5% & more.'],
  ['Привет!', ''],
  ['...', ''],
  ['   ', ''],
  ['Fine—whatever.', 'Fine, whatever.'],
  ['Wait – what?', 'Wait, what?'],
  ['—Hmph.', 'Hmph.'],
];

describe('speakableText', () => {
  it.each(cases)('%j -> %j', (input, output) => expect(speakableText(input)).toBe(output));
});
