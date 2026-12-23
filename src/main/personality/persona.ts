import { createHash } from 'node:crypto';
import { helloOf, type Personality } from '../../shared/personalities';
import type { CannedLine } from '../../shared/types';
import type { CharacterSheet } from '../brain/character';
import { wordsOf } from './index';
import type { Words } from './words';

/** Who she is right now: everything that speaks for her asks here, so a change in Settings counts at once. */
export interface Persona {
  sheet(): CharacterSheet;
  words(): Words;
  hello(): CannedLine;
  /** Names the character a chat was held in. An edited own file is a new character: her old replies would hide the change. */
  key(): string;
}

const fingerprint = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16);

export function createPersona(deps: { current(): Personality; sheet(p: Personality): CharacterSheet }): Persona {
  const sheet = (): CharacterSheet => deps.sheet(deps.current());
  return {
    sheet,
    words: () => wordsOf(deps.current()),
    hello: () => helloOf(deps.current()),
    key: () => (deps.current() === 'own' ? `own:${fingerprint(`${sheet().name}\n${sheet().body}`)}` : deps.current())
  };
}

/** Every character.md Mochi shipped before there were personalities. */
const SHIPPED = new Set(['08ed5cbbe647c97f', 'e2f7f537f56a5c6b']);

/**
 * Settings written before there were personalities: who she was. A character file the user changed stays in charge.
 * null: the settings already say, or cannot be read (then they must not be written either).
 */
export function firstPersonality(settings: string | null, ownSheet: string | null): Personality | null {
  if (settings === null) return null;
  try {
    const parsed: unknown = JSON.parse(settings.replace(/^\uFEFF/, ''));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed) || 'personality' in parsed) return null;
  } catch {
    return null;
  }
  if (ownSheet === null) return 'tsundere';
  return SHIPPED.has(fingerprint(ownSheet.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim())) ? 'tsundere' : 'own';
}
