import { win32 } from 'node:path';
import { Ollama } from 'ollama';
import type { Message } from 'ollama';
import type { ChatChunk, ChatFn, ChatMessage, OllamaSettings, ToolCall } from '../../shared/types';

/** The same context size on every request that loads or uses the model: a different value makes Ollama reload it. */
export const OLLAMA_NUM_CTX = 8192;

export type BrainErrorCode = 'unreachable' | 'model-missing' | 'unknown';

export class BrainError extends Error {
  constructor(
    readonly code: BrainErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'BrainError';
  }
}

/** Ollama refused the `tools` field: the caller may retry the request without tools. */
export class ToolsUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolsUnsupportedError';
  }
}

/** The model produced a tool call Ollama could not use. The message is fixed on purpose: raw errors can echo the arguments. */
export class ToolCallError extends Error {
  constructor(message = 'the model sent a broken tool call') {
    super(message);
    this.name = 'ToolCallError';
  }
}

function toOllamaMessage(m: ChatMessage): Message {
  return {
    role: m.role,
    content: m.content,
    ...(m.images ? { images: m.images } : {}),
    ...(m.toolCalls ? { tool_calls: m.toolCalls.map((c) => ({ function: { name: c.name, arguments: c.args } })) } : {}),
    ...(m.toolName ? { tool_name: m.toolName } : {}),
  };
}

function parseArgs(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    try {
      return parseArgs(JSON.parse(raw));
    } catch {
      return {};
    }
  }
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function mapError(err: unknown): BrainError {
  if (err instanceof BrainError) return err;
  const e = err as { message?: unknown; status_code?: unknown; cause?: { code?: unknown } } | null;
  const message = typeof e?.message === 'string' ? e.message : String(err);
  if (message.includes('fetch failed') || message.includes('ECONNREFUSED') || e?.cause?.code === 'ECONNREFUSED') {
    return new BrainError('unreachable', message);
  }
  if (e?.status_code === 404 || message.toLowerCase().includes('not found')) {
    return new BrainError('model-missing', message);
  }
  return new BrainError('unknown', message);
}

export function createOllamaChat(cfg: OllamaSettings): ChatFn {
  return async function* (messages, signal, opts): AsyncGenerator<ChatChunk> {
    if (signal.aborted) return;
    // ollama-js chat() takes no signal, so carry it via a custom fetch: this cancels the
    // request even while response headers are still pending (e.g. cold model load).
    const client = new Ollama({
      host: cfg.host,
      fetch: (input, init) =>
        fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, signal]) : signal }),
    });
    let stream: { abort(): void } | undefined;
    let finished = false;
    const onAbort = () => stream?.abort();
    signal.addEventListener('abort', onAbort);
    try {
      const it = await client.chat({
        model: cfg.model,
        messages: messages.map(toOllamaMessage),
        stream: true,
        keep_alive: cfg.keepAlive,
        options: { num_ctx: OLLAMA_NUM_CTX },
        ...(opts?.tools
          ? {
              tools: opts.tools.map((t) => ({
                type: 'function',
                function: { name: t.name, description: t.description, parameters: t.parameters },
              })),
            }
          : {}),
        ...(cfg.disableThinking ? { think: false } : {}),
      });
      stream = it;
      if (signal.aborted) it.abort();
      for await (const part of it) {
        if (signal.aborted) return;
        const content = part.message?.content;
        if (content) yield { type: 'text', delta: content };
        const calls = part.message?.tool_calls;
        if (calls?.length) {
          const mapped: ToolCall[] = calls
            .filter((c) => typeof c?.function?.name === 'string' && c.function.name !== '')
            .map((c) => ({ name: c.function.name, args: parseArgs(c.function.arguments) }));
          if (mapped.length === 0) throw new ToolCallError();
          yield { type: 'tool-calls', calls: mapped };
        }
      }
      finished = true;
    } catch (err) {
      finished = true;
      if (signal.aborted) return;
      if (err instanceof ToolCallError) throw err;
      const mapped = mapError(err);
      if (opts?.tools && /tool call/i.test(mapped.message)) throw new ToolCallError();
      if (mapped.message.includes('does not support tools')) throw new ToolsUnsupportedError(mapped.message);
      throw mapped;
    } finally {
      // Early return() by the consumer: release the HTTP stream.
      if (!finished) stream?.abort();
      signal.removeEventListener('abort', onAbort);
    }
  };
}

export type WarmUpResult = { ok: true } | { ok: false; skipped?: boolean; error?: string };

/** Load-only request (empty prompt): makes Ollama load the model and keep it resident. Never throws. */
export async function warmUpModel(
  cfg: OllamaSettings,
  client: {
    generate(req: { model: string; prompt: string; keep_alive?: string | number; options?: { num_ctx: number } }): Promise<unknown>;
  } = new Ollama({
    host: cfg.host,
  }),
): Promise<WarmUpResult> {
  if (!cfg.model) return { ok: false, skipped: true };
  try {
    await client.generate({ model: cfg.model, prompt: '', keep_alive: cfg.keepAlive, options: { num_ctx: OLLAMA_NUM_CTX } });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Is the configured model resident in Ollama right now? Never throws; false if `ps` takes longer than timeoutMs. */
export async function isModelLoaded(
  cfg: OllamaSettings,
  client: { ps(): Promise<{ models: { name: string; model: string }[] }> } = new Ollama({ host: cfg.host }),
  timeoutMs = 1500,
): Promise<boolean> {
  if (!cfg.model) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    const res = await Promise.race([client.ps(), timeout]);
    if (res === null) return false;
    return res.models.some((m) => m.name === cfg.model || m.model === cfg.model);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Frees the model's memory (keep_alive 0). Never throws; true if Ollama accepted it. */
export async function unloadModel(
  cfg: OllamaSettings,
  client: { generate(req: { model: string; prompt: string; keep_alive?: string | number }): Promise<unknown> } = new Ollama({
    host: cfg.host,
  }),
): Promise<boolean> {
  if (!cfg.model) return false;
  try {
    await client.generate({ model: cfg.model, prompt: '', keep_alive: 0 });
    return true;
  } catch {
    return false;
  }
}

export async function pingOllama(host: string): Promise<boolean> {
  try {
    const res = await fetch(`${host}/api/version`, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Model names Ollama has pulled (`/api/tags`); an empty list when Ollama does not answer. */
export async function listModels(host: string): Promise<string[]> {
  try {
    const res = await fetch(`${host}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return [];
    const body = (await res.json()) as { models?: { name?: unknown }[] };
    return (body.models ?? []).map((m) => m.name).filter((n): n is string => typeof n === 'string');
  } catch {
    return [];
  }
}

export async function ensureOllama(opts: {
  ping: () => Promise<boolean>;
  startServe: () => void;
  timeoutMs?: number;
  intervalMs?: number;
}): Promise<boolean> {
  if (await opts.ping()) return true;
  opts.startServe();
  const timeoutMs = opts.timeoutMs ?? 10000;
  const intervalMs = opts.intervalMs ?? 500;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, intervalMs));
    if (await opts.ping()) return true;
  }
  return false;
}

/**
 * Where the official Ollama installer puts ollama.exe (per user), or null when it is not there.
 * A fresh install is not on this process's PATH until Windows restarts it, so the full path is what works.
 */
export function findOllamaExe(env: NodeJS.ProcessEnv, exists: (p: string) => boolean): string | null {
  const local = env['LOCALAPPDATA'];
  if (!local) return null;
  const exe = win32.join(local, 'Programs', 'Ollama', 'ollama.exe');
  return exists(exe) ? exe : null;
}

/** The part of a spawned child that startOllamaServe uses (node's ChildProcess fits). */
type ServeChild = {
  on(event: 'error', cb: (err: Error) => void): unknown;
  on(event: 'exit', cb: (code: number | null) => void): unknown;
  unref(): void;
};

/**
 * Starts `ollama serve` on Windows, for ensureOllama.
 *
 * Never `detached`: a detached process has no console, and then every runner Ollama starts
 * (GPU check, llama-server) gets a new console of its own, which shows as a terminal window.
 * A hidden cmd.exe instead gives Ollama a console with no window that its runners share.
 * `start /b` hands Ollama off so cmd exits at once and Ollama keeps running after Mochi closes;
 * `where /q` first, because `start` with an unknown program pops up an error dialog; with a known
 * full path (`exe`, from findOllamaExe) the lookup is skipped.
 */
export function startOllamaServe(
  spawnFn: (command: string, options: { shell: true; windowsHide: true; stdio: 'ignore' }) => ServeChild,
  log: (msg: string) => void = (msg) => console.error(msg),
  exe: string | null = null
): void {
  try {
    const command = exe ? `start "" /b "${exe}" serve` : 'where /q ollama && start "" /b ollama serve';
    const child = spawnFn(command, { shell: true, windowsHide: true, stdio: 'ignore' });
    child.on('error', (err) => log(`[ollama] could not start "ollama serve": ${err.message}`));
    child.on('exit', (code) => {
      if (code !== 0) log(`[ollama] could not start "ollama serve" (is it installed and on PATH?): shell exit code ${code}`);
    });
    child.unref();
  } catch (err) {
    log(`[ollama] could not start "ollama serve": ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof BrainError) {
    // Point at the setup window: a new user has never heard of Ollama or the settings file.
    if (err.code === 'unreachable') return "My brain isn't answering... (Ollama isn't running. Right-click me → Setup… fixes that.)";
    if (err.code === 'model-missing') {
      return "I don't have a brain loaded! (My model isn't downloaded yet. Right-click me → Setup… gets it.)";
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  return `Something went wrong in my head... (${msg})`;
}
