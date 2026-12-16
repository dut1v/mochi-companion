import { MAX_FACTS, type MemoryStore } from '../memory/memory-store';
import type { ToolDef } from './registry';

const NOT_FOUND = "I don't remember anything like that.";

/** Facts go back into the system prompt: no newlines, so none can forge a rule line. */
const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim();

export function factTools(store: MemoryStore): ToolDef[] {
  return [
    {
      name: 'remember',
      description:
        'Save a lasting fact about the user when they ask you to remember it (Russian: запомни) or plainly state one (name, birthday, likes). Never for greetings, questions, moods or small talk.',
      params: {
        properties: { fact: { type: 'string', description: 'The fact, short, e.g. "Likes green tea"', minLength: 3, maxLength: 200 } },
        required: ['fact'],
      },
      async run(args, ctx) {
        const r = store.addFact(oneLine(String(args.fact)), ctx.now());
        if (r === 'full') return { ok: false, text: `My memory is full (${MAX_FACTS} facts). Ask which one to forget.`, followUp: true };
        if (r === 'duplicate') return { ok: true, text: 'I already know that.', followUp: false };
        return { ok: true, text: 'Remembered.', followUp: false };
      },
    },
    {
      name: 'forget',
      description: 'Forget a remembered fact: give its #id, or some words of it.',
      params: {
        properties: { fact: { type: 'string', description: 'The #id (like #3) or words of the fact', minLength: 1, maxLength: 200 } },
        required: ['fact'],
      },
      async run(args) {
        const q = oneLine(String(args.fact));
        const facts = store.facts();
        const byId = /^#(\d+)$/.exec(q);
        if (byId) {
          return store.removeFact(Number(byId[1]))
            ? { ok: true, text: 'Forgotten.', followUp: false }
            : { ok: false, text: NOT_FOUND, followUp: true };
        }
        const lower = q.toLowerCase();
        const exact = facts.filter((f) => f.text.toLowerCase() === lower);
        const hits = exact.length > 0 ? exact : facts.filter((f) => f.text.toLowerCase().includes(lower));
        if (hits.length === 0) return { ok: false, text: NOT_FOUND, followUp: true };
        if (hits.length > 1) {
          return { ok: false, text: `Which one? ${hits.map((f) => `#${f.id} ${f.text}`).join('; ')}`, followUp: true };
        }
        store.removeFact(hits[0].id);
        return { ok: true, text: 'Forgotten.', followUp: false };
      },
    },
  ];
}
