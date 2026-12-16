// Live check of the local model's tool calling. Usage: npx tsx scripts/tool-check.ts
// Real Ollama, real system prompt and the real 13 tool schemas; the tools are fakes that only record the call
// (nothing is opened, pressed or captured). Prints the tool name and time per prompt, never argument values.
import { readFileSync } from 'node:fs';
import { DEFAULT_SETTINGS, loadSettings } from '../src/shared/settings';
import { createAssistant } from '../src/main/assistant';
import { buildSystemPrompt, parseCharacter } from '../src/main/brain/character';
import { Conversation } from '../src/main/brain/conversation';
import { createOllamaChat, pingOllama } from '../src/main/brain/ollama';
import { openMemoryStore } from '../src/main/memory/memory-store';

interface Case {
  prompt: string;
  expect: string[];
  argsOk?: (args: Record<string, unknown>) => boolean;
}

const TOOL_CASES: Case[] = [
  { prompt: 'открой блокнот', expect: ['open_app'] },
  { prompt: 'open youtube', expect: ['open_url', 'web_search'] },
  { prompt: 'найди рецепт борща', expect: ['web_search'] },
  { prompt: 'поставь таймер на 10 минут', expect: ['set_timer'], argsOk: (a) => Number(a['seconds']) === 600 },
  { prompt: 'remind me at 21:00 to call mom', expect: ['set_reminder'] },
  { prompt: 'какие у меня напоминания', expect: ['list_reminders'] },
  { prompt: 'следующий трек', expect: ['media_control'] },
  { prompt: 'сделай громкость 30', expect: ['set_volume'] },
  { prompt: 'как там мой комп', expect: ['system_status'] },
  { prompt: 'запомни, что я люблю чай', expect: ['remember'] }
];
const NO_TOOL_PROMPTS = ['как дела?', 'расскажи шутку'];

async function main(): Promise<void> {
  const settings = loadSettings('config/settings.json');
  if (!(await pingOllama(settings.ollama.host))) {
    console.error(`Ollama is not reachable at ${settings.ollama.host}`);
    process.exit(1);
  }
  const sheet = parseCharacter(readFileSync('config/character.md', 'utf8'));
  const chat = createOllamaChat(settings.ollama);
  const assistant = createAssistant({
    settings: { ...settings, tools: { ...DEFAULT_SETTINGS.tools, ...settings.tools, enabled: true } },
    store: openMemoryStore(':memory:', () => {}),
    chat,
    probe: null,
    launcher: { list: async () => [], launch: async () => {} },
    keys: null,
    open: async () => {},
    capture: async () => null,
    load: { sample: () => ({ cpu: 0, freeRam: 1 }) },
    nvidiaSmi: async () => null,
    canSummarize: () => false,
    canDeliver: () => false,
    deliver: () => {},
    now: () => Date.now(),
    setTimer: () => () => {},
    log: () => {}
  });
  const registry = assistant.registry;
  if (!registry) throw new Error('registry missing');
  console.log(`tools: ${registry.schemas().length}, model: ${settings.ollama.model}`);

  async function ask(prompt: string): Promise<{ calls: { name: string; args: Record<string, unknown> }[]; ms: number; error: string | null }> {
    const calls: { name: string; args: Record<string, unknown> }[] = [];
    const conversation = new Conversation({
      chat,
      systemPrompt: () => buildSystemPrompt(sheet, { userName: '', now: new Date(), tools: true }),
      tools: {
        schemas: () => registry!.schemas(),
        // A fake: only records the call. followUp false keeps it to one model round.
        call: async (c) => {
          calls.push({ name: c.name, args: c.args });
          return { ok: true, text: 'Done.', followUp: false };
        }
      }
    });
    const t0 = performance.now();
    let error: string | null = null;
    for await (const ev of conversation.send(prompt)) if (ev.type === 'error') error = ev.message;
    return { calls, ms: Math.round(performance.now() - t0), error };
  }

  await ask('hi'); // warm-up: loads the model
  let toolOk = 0;
  for (const c of TOOL_CASES) {
    const r = await ask(c.prompt);
    const names = r.calls.map((x) => x.name);
    const ok = r.calls.length > 0 && c.expect.includes(names[0]) && (c.argsOk?.(r.calls[0].args) ?? true);
    if (ok) toolOk++;
    console.log(`${ok ? 'OK  ' : 'FAIL'} | ${c.prompt} | ${names.join(', ') || 'none'} | ${r.ms} ms${r.error ? ` | error: ${r.error}` : ''}`);
  }
  let cleanOk = 0;
  for (const p of NO_TOOL_PROMPTS) {
    const r = await ask(p);
    const ok = r.calls.length === 0 && !r.error;
    if (ok) cleanOk++;
    console.log(`${ok ? 'OK  ' : 'FAIL'} | ${p} | ${r.calls.map((x) => x.name).join(', ') || 'none'} | ${r.ms} ms${r.error ? ` | error: ${r.error}` : ''}`);
  }
  console.log(`tool-check: ${toolOk}/${TOOL_CASES.length} tool prompts correct, ${cleanOk}/${NO_TOOL_PROMPTS.length} no-tool prompts clean`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
