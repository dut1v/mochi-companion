import matter from 'gray-matter';
import type { Activity } from '../events/focus-tracker';
import { appLabel } from '../events/types';

const TITLE_MAX = 60;

export interface CharacterSheet {
  name: string;
  body: string;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function parseCharacter(markdown: string): CharacterSheet {
  const parsed = matter(markdown);
  const rawName: unknown = parsed.data.name;
  const name = typeof rawName === 'string' ? rawName.trim() : '';
  if (!name) throw new Error('character.md: "name" is required');
  return { name, body: parsed.content.trim() };
}

export function buildSystemPrompt(sheet: CharacterSheet, ctx: { userName: string; now: Date; activity?: Activity | null }): string {
  const { now } = ctx;
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const lines = [
    `You are ${sheet.name}. Stay in character at all times.`,
    '',
    sheet.body,
    '',
    'Rules:',
    '- Always reply in English, even when the user writes in Russian or another language.',
    '- Never write Cyrillic letters or Russian words, not even to quote the user.',
    '- Keep replies to 1-3 short sentences unless the user asks for more.',
    '- Start every reply with exactly one emotion tag: [neutral], [happy], [annoyed], [embarrassed], [sad], [surprised] or [sleepy]. Nothing may come before the tag.',
    '- Never say you are an AI, a language model or an assistant. Never break character.',
    '- Your words appear in a small speech bubble: no emoji, no markdown, no lists.',
    `Current local time: ${WEEKDAYS[now.getDay()]} ${hh}:${mm}.`,
  ];
  const { activity } = ctx;
  if (activity) {
    const title = activity.title.length > TITLE_MAX ? `${activity.title.slice(0, TITLE_MAX)}…` : activity.title;
    lines.push(
      `The user is in ${appLabel(activity.app)}${title ? ` ("${title}")` : ''} for ${Math.floor(activity.sinceMs / 60000)} min.`,
    );
  }
  const userName = ctx.userName.trim();
  if (userName) lines.push(`Call the user "${userName}".`);
  return lines.join('\n');
}
