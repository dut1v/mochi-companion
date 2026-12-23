// Usage: npx tsx scripts/compare-models.ts <tag> [<tag>...]
// Set COMPARE_OUT=<file> to also append the full output to a UTF-8 file.
import { appendFileSync, readFileSync } from 'node:fs';
import { Ollama } from 'ollama';
import { createOllamaChat, pingOllama } from '../src/main/brain/ollama';
import { buildSystemPrompt, parseCharacter } from '../src/main/brain/character';
import { loadSettings } from '../src/shared/settings';

const PHRASES = [
  'hi',
  "It's 3 AM and I'm still playing games.",
  'Thanks for helping me today!',
  'Привет! Как дела?',
  'Tell me about yourself.',
];
const TAG_RE = /^\s*\[(neutral|happy|annoyed|embarrassed|sad|surprised|sleepy)\]/i;
const CYR_RE = /[Ѐ-ӿ]/;

const outFile = process.env.COMPARE_OUT;
function out(line = ''): void {
  console.log(line);
  if (outFile) appendFileSync(outFile, line + '\n', 'utf8');
}

async function run(
  chat: ReturnType<typeof createOllamaChat>,
  system: string,
  phrase: string,
): Promise<{ reply: string; first: number; total: number }> {
  const t0 = performance.now();
  let first = -1;
  let reply = '';
  const ctl = new AbortController();
  for await (const chunk of chat(
    [
      { role: 'system', content: system },
      { role: 'user', content: phrase },
    ],
    ctl.signal,
  )) {
    if (first < 0) first = performance.now() - t0;
    if (chunk.type === 'text') reply += chunk.delta;
  }
  return { reply, first: first < 0 ? performance.now() - t0 : first, total: performance.now() - t0 };
}

async function main(): Promise<void> {
  const tags = process.argv.slice(2);
  if (tags.length === 0) {
    console.error('Usage: npx tsx scripts/compare-models.ts <tag> [<tag>...]');
    process.exit(1);
  }
  const base = loadSettings('config/settings.json').ollama;
  if (!(await pingOllama(base.host))) {
    console.error(`Ollama is not reachable at ${base.host}`);
    process.exit(1);
  }
  const sheet = parseCharacter(readFileSync('config/personalities/tsundere.md', 'utf8'));
  const system = buildSystemPrompt(sheet, { userName: '', now: new Date() });
  const client = new Ollama({ host: base.host });

  for (const tag of tags) {
    out(`==================== ${tag} ====================`);
    try {
      const info = await client.show({ model: tag });
      const caps: string[] = (info as { capabilities?: string[] }).capabilities ?? [];
      const disableThinking = caps.includes('thinking');
      out(`capabilities: ${caps.join(', ')}  disableThinking=${disableThinking}`);
      const chat = createOllamaChat({ host: base.host, model: tag, keepAlive: base.keepAlive, disableThinking });

      const warm = await run(chat, system, 'hi');
      out(`cold-load (warm-up) first=${Math.round(warm.first)}ms total=${Math.round(warm.total)}ms`);
      out();

      let sumFirst = 0;
      let sumTotal = 0;
      let tagHits = 0;
      let enHits = 0;
      for (const phrase of PHRASES) {
        const r = await run(chat, system, phrase);
        const hasTag = TAG_RE.test(r.reply);
        const english = !CYR_RE.test(r.reply);
        if (hasTag) tagHits++;
        if (english) enHits++;
        sumFirst += r.first;
        sumTotal += r.total;
        const flags = [hasTag ? '' : 'NO TAG', english ? '' : 'NOT ENGLISH'].filter(Boolean).join(' ');
        out(`> ${phrase}`);
        out(r.reply.trim());
        out(`first=${Math.round(r.first)}ms total=${Math.round(r.total)}ms${flags ? '  ' + flags : ''}`);
        out();
      }
      const n = PHRASES.length;
      out(
        `SUMMARY ${tag}: avg first=${Math.round(sumFirst / n)}ms, avg total=${Math.round(sumTotal / n)}ms, ` +
          `tag ${tagHits}/${n}, english ${enHits}/${n}`,
      );
    } catch (err) {
      out(`ERROR ${tag}: ${err instanceof Error ? err.message : String(err)}`);
    }
    out();
  }
}

void main();
