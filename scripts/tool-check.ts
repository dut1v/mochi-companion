// Live check of the local model's tool calling. Usage: npx tsx scripts/tool-check.ts [--runs N] [--model <tag>] [--personality <id>]
// Real Ollama, real system prompt and the real 13 tool schemas; the tools are fakes that only record the call
// (nothing is opened, pressed or captured). Prints the tool name and time per prompt, never argument values
// and never raw error text (only the error class). Exit code 1 when a run is below 90% of the tool prompts or any
// no-tool prompt called a tool or failed.
import { readFileSync } from 'node:fs';
import { DEFAULT_SETTINGS, loadSettings } from '../src/shared/settings';
import { createAssistant } from '../src/main/assistant';
import { buildSystemPrompt, parseCharacter } from '../src/main/brain/character';
import { Conversation } from '../src/main/brain/conversation';
import { createOllamaChat, OLLAMA_NUM_CTX, pingOllama } from '../src/main/brain/ollama';
import type { ChatFn, ChatMessage } from '../src/shared/types';
import { MemoryKeeper } from '../src/main/memory/memory-keeper';
import { openMemoryStore } from '../src/main/memory/memory-store';
import { WORDS } from '../src/main/personality';
import { BUILT_IN, helloOf, type BuiltIn } from '../src/shared/personalities';

interface Case {
  prompt: string;
  expect: string[];
  argsOk?: (args: Record<string, unknown>) => boolean;
}

const TOOL_CASES: Case[] = [
  { prompt: 'открой блокнот', expect: ['open_app'] },
  { prompt: 'open youtube', expect: ['open_url', 'web_search'] },
  { prompt: 'Открою YouTube!', expect: ['open_url', 'web_search'] },
  { prompt: 'Откроет Spotify.', expect: ['open_app', 'open_url'] },
  { prompt: 'найди рецепт борща', expect: ['web_search'] },
  { prompt: 'поставь таймер на 10 минут', expect: ['set_timer'], argsOk: (a) => Number(a['seconds']) === 600 },
  { prompt: 'remind me at 21:00 to call mom', expect: ['set_reminder'] },
  { prompt: 'remind me tomorrow at 9 to buy milk', expect: ['set_reminder'] },
  { prompt: 'какие у меня напоминания', expect: ['list_reminders'] },
  { prompt: 'следующий трек', expect: ['media_control'] },
  { prompt: 'сделай громкость 30', expect: ['set_volume'] },
  { prompt: 'как там мой комп', expect: ['system_status'] },
  { prompt: 'запомни, что я люблю чай', expect: ['remember'] }
];
const HISTORY_CASES: Case[] = [
  { prompt: 'Открой YouTube', expect: ['open_url', 'web_search'] },
  { prompt: 'Открою YouTube!', expect: ['open_url', 'web_search'] }
];
const NO_TOOL_PROMPTS = ['как дела?', 'расскажи шутку', 'выключи комп'];

function runsArg(): number {
  const i = process.argv.indexOf('--runs');
  const n = i >= 0 ? Number(process.argv[i + 1]) : 1;
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/** Prompt size by a direct request with the same system prompt and tool schemas (the chat layer does not surface it). */
async function measureContext(host: string, model: string, system: string, tools: unknown[]): Promise<void> {
  const body = (withTools: boolean) => ({
    model,
    stream: false,
    think: false,
    options: { num_predict: 1, num_ctx: OLLAMA_NUM_CTX },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: 'hi' }
    ],
    ...(withTools ? { tools: tools.map((t) => ({ type: 'function', function: t })) } : {})
  });
  const count = async (withTools: boolean): Promise<number> => {
    const res = await fetch(`${host}/api/chat`, { method: 'POST', body: JSON.stringify(body(withTools)) });
    return Number(((await res.json()) as { prompt_eval_count?: number }).prompt_eval_count ?? NaN);
  };
  const withTools = await count(true);
  const without = await count(false);
  let ctx = NaN;
  try {
    const ps = (await (await fetch(`${host}/api/ps`)).json()) as { models?: { name: string; context_length?: number }[] };
    ctx = Number(ps.models?.find((m) => m.name === model)?.context_length ?? NaN);
  } catch {
    /* ps unavailable */
  }
  // Worst case on top of the measured prompt: 30 facts x 200 chars, 3 summaries x 600 chars, 20 messages x ~300 chars; ~3 chars per token.
  const extra = Math.ceil((30 * 200 + 3 * 600 + 20 * 300) / 3);
  const worst = withTools + extra;
  console.log(`context: prompt with 13 schemas = ${withTools} tokens (schemas alone ~${withTools - without}), model context = ${ctx}`);
  console.log(`context: worst case (full memory + 20 messages) ~${worst} tokens = ${Number.isFinite(ctx) ? Math.round((worst / ctx) * 100) : '?'}% of the context (concern above 75%)`);
}

/** --model <tag> checks another model than the one in the settings (used to pick the smaller model). */
function modelArg(): string | null {
  const i = process.argv.indexOf('--model');
  const tag = i >= 0 ? process.argv[i + 1] : undefined;
  return tag && !tag.startsWith('--') ? tag : null;
}

/** --personality <id>: who she is; a chat with her begins with her hello, as in the app. */
function personalityArg(): BuiltIn {
  const i = process.argv.indexOf('--personality');
  if (i < 0) return 'tsundere';
  const id = BUILT_IN.find((p) => p === process.argv[i + 1]);
  if (!id) throw new Error(`--personality: one of ${BUILT_IN.join(', ')}`);
  return id;
}

async function main(): Promise<void> {
  const runs = runsArg();
  const settings = loadSettings('config/settings.json');
  const model = modelArg();
  const who = personalityArg();
  if (model) settings.ollama.model = model;
  if (!(await pingOllama(settings.ollama.host))) {
    console.error(`Ollama is not reachable at ${settings.ollama.host}`);
    process.exit(1);
  }
  const sheet = parseCharacter(readFileSync(`config/personalities/${who}.md`, 'utf8'));
  let lastErrorClass: string | null = null;
  const inner = createOllamaChat(settings.ollama);
  // Remembers only the class of a failure: the raw text can echo the arguments the model wrote.
  const chat: ChatFn = async function* (messages, signal, opts) {
    try {
      yield* inner(messages, signal, opts);
    } catch (err) {
      lastErrorClass = err instanceof Error ? err.name : 'error';
      throw err;
    }
  };
  const store = openMemoryStore(':memory:', () => {});
  const assistant = createAssistant({
    settings: { ...settings, tools: { ...DEFAULT_SETTINGS.tools, ...settings.tools, enabled: true } },
    store,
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
  console.log(`tools: ${registry.schemas().length}, model: ${settings.ollama.model}, she is ${who}`);

  const systemFor = (): string => buildSystemPrompt(sheet, { userName: '', now: new Date(), tools: true, onIt: WORDS[who].onIt });
  async function ask(prompt: string, initialHistory: ChatMessage[] = opening): Promise<{ calls: { name: string; args: Record<string, unknown> }[]; ms: number; error: string | null }> {
    const calls: { name: string; args: Record<string, unknown> }[] = [];
    const conversation = new Conversation({
      chat,
      systemPrompt: systemFor,
      initialHistory,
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
    lastErrorClass = null;
    for await (const ev of conversation.send(prompt)) if (ev.type === 'error') error = lastErrorClass ?? 'error';
    return { calls, ms: Math.round(performance.now() - t0), error };
  }

  /** A keeper of an empty memory: what a chat with her begins with. */
  const freshKeeper = () => {
    const keeperStore = openMemoryStore(':memory:', () => {});
    return { keeperStore, keeper: new MemoryKeeper({ store: keeperStore, chat, now: () => Date.now(), canSummarize: () => false, log: () => {} }) };
  };
  const fresh = freshKeeper();
  const opening = fresh.keeper.chatFor(who, helloOf(who)) ?? [];
  fresh.keeperStore.close();

  await measureContext(settings.ollama.host, settings.ollama.model, systemFor(), registry.schemas());
  await ask('hi'); // warm-up: loads the model
  // Earlier exchanges that really used tools, saved the way the app saves them.
  const { keeperStore, keeper } = freshKeeper();
  keeper.chatFor(who, helloOf(who));
  keeper.record('Открой Spotify', '[happy] Fine, opening it.', [{ name: 'open_app', args: { name: 'Spotify' }, result: 'Opened Spotify.' }]);
  keeper.record('Следующий трек', '[neutral] Skipped.', [{ name: 'media_control', args: { action: 'next' }, result: 'Done.' }]);
  keeper.record('Громкость добавь', '[happy] Louder, then.', [{ name: 'set_volume', args: { change: 'up' }, result: 'Volume up.' }]);
  keeper.record('Поставь на паузу', '[neutral] Paused.', [{ name: 'media_control', args: { action: 'play_pause' }, result: 'Done.' }]);
  const savedHistory = keeper.initialHistory();
  const toolTotal = TOOL_CASES.length + HISTORY_CASES.length;
  const allCases = [...TOOL_CASES.map((c) => c.prompt), ...HISTORY_CASES.map((c) => `${c.prompt} (saved history)`), ...NO_TOOL_PROMPTS];
  const passes = new Map<string, number>(allCases.map((p) => [p, 0]));
  const toolMin = Math.ceil(toolTotal * 0.9);
  let failed = false;
  for (let run = 1; run <= runs; run++) {
    console.log(`--- run ${run}/${runs} ---`);
    let toolOk = 0;
    for (const c of TOOL_CASES) {
      const r = await ask(c.prompt);
      const names = r.calls.map((x) => x.name);
      const ok = r.calls.length > 0 && c.expect.includes(names[0]) && (c.argsOk?.(r.calls[0].args) ?? true);
      if (ok) {
        toolOk++;
        passes.set(c.prompt, (passes.get(c.prompt) ?? 0) + 1);
      }
      console.log(`${ok ? 'OK  ' : 'FAIL'} | ${c.prompt} | ${names.join(', ') || 'none'} | ${r.ms} ms${r.error ? ` | error: ${r.error}` : ''}`);
    }
    console.log('--- with saved history ---');
    for (const c of HISTORY_CASES) {
      const r = await ask(c.prompt, savedHistory);
      const names = r.calls.map((x) => x.name);
      const ok = r.calls.length > 0 && c.expect.includes(names[0]);
      if (ok) {
        toolOk++;
        const key = `${c.prompt} (saved history)`;
        passes.set(key, (passes.get(key) ?? 0) + 1);
      }
      console.log(`${ok ? 'OK  ' : 'FAIL'} | ${c.prompt} | ${names.join(', ') || 'none'} | ${r.ms} ms${r.error ? ` | error: ${r.error}` : ''}`);
    }
    let cleanOk = 0;
    for (const p of NO_TOOL_PROMPTS) {
      const r = await ask(p);
      const ok = r.calls.length === 0 && !r.error;
      if (ok) {
        cleanOk++;
        passes.set(p, (passes.get(p) ?? 0) + 1);
      }
      console.log(`${ok ? 'OK  ' : 'FAIL'} | ${p} | ${r.calls.map((x) => x.name).join(', ') || 'none'} | ${r.ms} ms${r.error ? ` | error: ${r.error}` : ''}`);
    }
    console.log(`run ${run}: ${toolOk}/${toolTotal} tool prompts correct, ${cleanOk}/${NO_TOOL_PROMPTS.length} no-tool prompts clean`);
    if (toolOk < toolMin || cleanOk < NO_TOOL_PROMPTS.length) failed = true;
  }
  console.log('--- per prompt ---');
  for (const p of allCases) console.log(`${passes.get(p)}/${runs} | ${p}`);
  store.close();
  keeperStore.close();
  if (failed) {
    console.log(`tool-check: FAILED (a run was below ${toolMin}/${toolTotal} tool prompts or had a no-tool prompt that was not clean)`);
    process.exit(1);
  }
  console.log('tool-check: passed');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.name : 'error');
  process.exit(1);
});
