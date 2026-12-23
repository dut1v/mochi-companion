import type { BuiltIn, Personality } from '../../shared/personalities';
import { chuunibyou } from './chuunibyou';
import { dandere } from './dandere';
import { deredere } from './deredere';
import { himedere } from './himedere';
import { kuudere } from './kuudere';
import { nemuidere } from './nemuidere';
import { oneesan } from './oneesan';
import { tsundere } from './tsundere';
import type { Words } from './words';

export const WORDS: Record<BuiltIn, Words> = { tsundere, deredere, kuudere, dandere, himedere, nemuidere, oneesan, chuunibyou };

/** The ready-made words that go with a personality; the user's own character keeps the ones she always had. */
export function wordsOf(p: Personality): Words {
  return p === 'own' ? WORDS.tsundere : WORDS[p];
}
