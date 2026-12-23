import { EMOTIONS, type CannedLine, type Emotion } from './types';

/** Who she can be. The cards in Settings show the name, the hint and the hello; she says the hello when she is picked. */
export const PERSONALITIES = {
  tsundere: { name: 'Tsundere', hint: 'prickly, secretly cares', hello: '[annoyed] Finally you show up, baka. N-not that I was waiting.' },
  deredere: { name: 'Deredere', hint: 'sunny and loving', hello: "[happy] You're back! So glad to see you, nya!" },
  kuudere: { name: 'Kuudere', hint: 'calm, few words', hello: '[neutral] You are back.' },
  dandere: { name: 'Dandere', hint: 'shy and quiet', hello: "[embarrassed] H-hello... I'm glad you're back." },
  himedere: { name: 'Himedere', hint: 'a royal highness', hello: '[neutral] Your return is noted, my servant.' },
  nemuidere: { name: 'Nemuidere', hint: 'always half asleep', hello: '[sleepy] Mm... hi. Came back... for a nap?' },
  oneesan: { name: 'Onee-san', hint: 'caring big sister', hello: '[happy] There you are. Come sit, you worked hard today.' },
  chuunibyou: { name: 'Chuunibyou', hint: 'thinks she has dark powers', hello: '[surprised] Back from the land of the living, chosen one?' }
} as const satisfies Record<string, { name: string; hint: string; hello: string }>;

export type BuiltIn = keyof typeof PERSONALITIES;
/** 'own': the character the user wrote in character.md. */
export type Personality = BuiltIn | 'own';
export const BUILT_IN = Object.keys(PERSONALITIES) as BuiltIn[];
export const HELLO_OWN = '[happy] Hi. This is me, the way you wrote me.';

export function isPersonality(v: unknown): v is Personality {
  return v === 'own' || (BUILT_IN as readonly unknown[]).includes(v);
}

/** "[mood] words" as a line she can say; without a known mood it is neutral. */
export function said(raw: string): CannedLine {
  const m = /^\[([a-z]+)\]\s*(.*)$/s.exec(raw);
  return m && (EMOTIONS as readonly string[]).includes(m[1]!) ? { emotion: m[1] as Emotion, text: m[2]!.trim() } : { emotion: 'neutral', text: raw.trim() };
}

export function helloOf(p: Personality): CannedLine {
  return said(p === 'own' ? HELLO_OWN : PERSONALITIES[p].hello);
}
