import { describe, it, expect, vi } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ensureOllama, findOllamaExe, listModels, startOllamaServe, createOllamaChat, warmUpModel, isModelLoaded, unloadModel, ToolsUnsupportedError, ToolCallError, OLLAMA_NUM_CTX } from './ollama';
import { loadSettings } from '../../shared/settings';

const collect = async <T>(it: AsyncIterable<T>) => {
  const out: T[] = [];
  for await (const e of it) out.push(e);
  return out;
};

describe('warmUpModel', () => {
  const cfg = { host: 'http://127.0.0.1:11434', model: 'm', keepAlive: '30m', disableThinking: true };
  it('skips when no model is configured', async () => {
    const generate = vi.fn();
    expect(await warmUpModel({ ...cfg, model: '' }, { generate })).toEqual({ ok: false, skipped: true });
    expect(generate).not.toHaveBeenCalled();
  });
  it('sends a load-only request with keep_alive', async () => {
    const generate = vi.fn().mockResolvedValue({});
    expect(await warmUpModel(cfg, { generate })).toEqual({ ok: true });
    expect(generate).toHaveBeenCalledWith({ model: 'm', prompt: '', keep_alive: '30m', options: { num_ctx: OLLAMA_NUM_CTX } });
    expect(OLLAMA_NUM_CTX).toBe(8192);
  });
  it('reports a failure instead of throwing', async () => {
    const generate = vi.fn().mockRejectedValue(new Error('boom'));
    expect(await warmUpModel(cfg, { generate })).toEqual({ ok: false, error: 'boom' });
  });
});

describe('isModelLoaded / unloadModel', () => {
  const cfg = { host: 'http://127.0.0.1:11434', model: 'ornith-1.5:9b', keepAlive: '30m', disableThinking: true };
  it('isModelLoaded asks ollama ps', async () => {
    const ps = vi.fn().mockResolvedValue({ models: [{ name: 'ornith-1.5:9b', model: 'ornith-1.5:9b' }] });
    expect(await isModelLoaded(cfg, { ps })).toBe(true);
    expect(await isModelLoaded({ ...cfg, model: 'other:1b' }, { ps })).toBe(false);
    expect(await isModelLoaded({ ...cfg, model: '' }, { ps })).toBe(false);
    expect(await isModelLoaded(cfg, { ps: vi.fn().mockRejectedValue(new Error('down')) })).toBe(false);
  });
  it('isModelLoaded gives up on a slow ps and says false', async () => {
    vi.useFakeTimers();
    try {
      const ps = vi.fn(() => new Promise<{ models: { name: string; model: string }[] }>(() => {}));
      const p = isModelLoaded(cfg, { ps });
      await vi.advanceTimersByTimeAsync(1499);
      let done = false;
      void p.then(() => (done = true));
      await vi.advanceTimersByTimeAsync(0);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await p).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
  it('unloadModel sends keep_alive 0', async () => {
    const generate = vi.fn().mockResolvedValue({});
    expect(await unloadModel(cfg, { generate })).toBe(true);
    expect(generate).toHaveBeenCalledWith({ model: 'ornith-1.5:9b', prompt: '', keep_alive: 0 });
    expect(await unloadModel(cfg, { generate: vi.fn().mockRejectedValue(new Error('x')) })).toBe(false);
    const never = vi.fn();
    expect(await unloadModel({ ...cfg, model: '' }, { generate: never })).toBe(false);
    expect(never).not.toHaveBeenCalled();
  });
});

/** Fake Ollama over HTTP: records request bodies, replies with NDJSON parts (or an error status). */
async function withFakeOllama<T>(
  reply: { parts?: unknown[]; status?: number; error?: string },
  run: (host: string, bodies: Record<string, unknown>[]) => Promise<T>,
): Promise<T> {
  const bodies: Record<string, unknown>[] = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      bodies.push(JSON.parse(raw));
      if (reply.status) {
        res.writeHead(reply.status, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: reply.error }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      for (const p of [...(reply.parts ?? []), { model: 'm', created_at: '', message: { role: 'assistant', content: '' }, done: true }])
        res.write(JSON.stringify(p) + '\n');
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  try {
    return await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, bodies);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}
const cfgFor = (host: string) => ({ host, model: 'm', keepAlive: '1m', disableThinking: true });
const part = (message: Record<string, unknown>) => ({ model: 'm', created_at: '', message: { role: 'assistant', ...message }, done: false });

describe('createOllamaChat tools and images', () => {
  it('maps messages, images and tools to the Ollama request', async () => {
    await withFakeOllama({ parts: [part({ content: 'ok' })] }, async (host, bodies) => {
      const chat = createOllamaChat(cfgFor(host));
      const tools = [{ name: 'open_app', description: 'Opens an app', parameters: { type: 'object', properties: {} } }];
      await collect(
        chat(
          [
            { role: 'system', content: 'SYS' },
            { role: 'user', content: 'look', images: ['AAAA'] },
            { role: 'assistant', content: '', toolCalls: [{ name: 'open_app', args: { name: 'Notepad' } }] },
            { role: 'tool', content: 'done', toolName: 'open_app' },
          ],
          new AbortController().signal,
          { tools },
        ),
      );
      expect(bodies).toHaveLength(1);
      expect(bodies[0]).toMatchObject({
        model: 'm',
        stream: true,
        tools: [
          {
            type: 'function',
            function: { name: 'open_app', description: 'Opens an app', parameters: { type: 'object', properties: {} } },
          },
        ],
        messages: [
          { role: 'system', content: 'SYS' },
          { role: 'user', content: 'look', images: ['AAAA'] },
          { role: 'assistant', content: '', tool_calls: [{ function: { name: 'open_app', arguments: { name: 'Notepad' } } }] },
          { role: 'tool', content: 'done', tool_name: 'open_app' },
        ],
      });
    });
  });
  it('sends no tools field when none are offered', async () => {
    await withFakeOllama({ parts: [part({ content: 'ok' })] }, async (host, bodies) => {
      await collect(createOllamaChat(cfgFor(host))([{ role: 'user', content: 'hi' }], new AbortController().signal));
      expect(bodies[0]).not.toHaveProperty('tools');
    });
  });
  it('yields text and tool-call chunks', async () => {
    const parts = [
      part({ content: 'Fine.' }),
      part({ content: '', tool_calls: [{ function: { name: 'open_app', arguments: { name: 'Notepad' } } }] }),
    ];
    await withFakeOllama({ parts }, async (host) => {
      const out = await collect(createOllamaChat(cfgFor(host))([{ role: 'user', content: 'hi' }], new AbortController().signal));
      expect(out).toEqual([
        { type: 'text', delta: 'Fine.' },
        { type: 'tool-calls', calls: [{ name: 'open_app', args: { name: 'Notepad' } }] },
      ]);
    });
  });
  it('parses string arguments and survives bad JSON', async () => {
    const parts = [
      part({
        tool_calls: [
          { function: { name: 'set_timer', arguments: '{"seconds":300}' } },
          { function: { name: 'bad', arguments: '{oops' } },
        ],
      }),
    ];
    await withFakeOllama({ parts }, async (host) => {
      const out = await collect(createOllamaChat(cfgFor(host))([{ role: 'user', content: 'hi' }], new AbortController().signal));
      expect(out).toEqual([
        {
          type: 'tool-calls',
          calls: [
            { name: 'set_timer', args: { seconds: 300 } },
            { name: 'bad', args: {} },
          ],
        },
      ]);
    });
  });
  it('turns "does not support tools" into ToolsUnsupportedError', async () => {
    await withFakeOllama({ status: 400, error: 'registry.ollama.ai/library/m does not support tools' }, async (host) => {
      const chat = createOllamaChat(cfgFor(host));
      await expect(collect(chat([{ role: 'user', content: 'hi' }], new AbortController().signal, { tools: [] }))).rejects.toBeInstanceOf(
        ToolsUnsupportedError,
      );
    });
  });
});

describe('num_ctx on every chat request', () => {
  it('is sent with and without tools', async () => {
    await withFakeOllama({ parts: [part({ content: 'ok' })] }, async (host, bodies) => {
      const chat = createOllamaChat(cfgFor(host));
      await collect(chat([{ role: 'user', content: 'hi' }], new AbortController().signal, { tools: [] }));
      await collect(chat([{ role: 'user', content: 'hi' }], new AbortController().signal));
      expect(bodies).toHaveLength(2);
      for (const b of bodies) expect((b.options as { num_ctx: number }).num_ctx).toBe(OLLAMA_NUM_CTX);
    });
  });
});

describe('broken tool calls', () => {
  const RAW = 'llama-server returned invalid tool call arguments: unexpected end of JSON input (arguments: call mom)';
  const ask = (host: string, tools: unknown[] | undefined) =>
    collect(
      createOllamaChat(cfgFor(host))([{ role: 'user', content: 'hi' }], new AbortController().signal, tools ? { tools: tools as never } : undefined),
    );
  it('a tool-call error with tools offered becomes ToolCallError without the raw text', async () => {
    await withFakeOllama({ status: 500, error: RAW }, async (host) => {
      const err = await ask(host, []).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ToolCallError);
      expect((err as Error).message).toBe('the model sent a broken tool call');
      expect((err as Error).message).not.toContain('mom');
    });
  });
  it('the same error without tools stays a plain brain error', async () => {
    await withFakeOllama({ status: 500, error: RAW }, async (host) => {
      const err = await ask(host, undefined).catch((e: unknown) => e);
      expect(err).not.toBeInstanceOf(ToolCallError);
    });
  });
  it('drops calls without a string name, and throws when every call was malformed', async () => {
    const mixed = [part({ tool_calls: [{ function: { arguments: {} } }, { function: { name: 'open_app', arguments: { name: 'N' } } }] })];
    await withFakeOllama({ parts: mixed }, async (host) => {
      expect(await ask(host, [])).toEqual([{ type: 'tool-calls', calls: [{ name: 'open_app', args: { name: 'N' } }] }]);
    });
    const allBad = [part({ tool_calls: [{ function: { arguments: {} } }, { function: { name: 5, arguments: {} } }] })];
    await withFakeOllama({ parts: allBad }, async (host) => {
      await expect(ask(host, [])).rejects.toBeInstanceOf(ToolCallError);
    });
  });
});

describe('startOllamaServe', () => {
  type Handlers = { error?: (err: Error) => void; exit?: (code: number | null) => void };
  function fakeChild(handlers: Handlers = {}) {
    const child = {
      on(event: string, cb: never) {
        (handlers as Record<string, unknown>)[event] = cb;
        return child;
      },
      unref: vi.fn()
    };
    return child;
  }

  it('starts ollama through a hidden shell, never detached (a console-less Ollama opens a terminal window per runner)', () => {
    const spawn = vi.fn((_cmd: string, _opts: object) => fakeChild());
    startOllamaServe(spawn, () => {});
    expect(spawn).toHaveBeenCalledTimes(1);
    const [cmd, opts] = spawn.mock.calls[0]!;
    expect(cmd).toBe('where /q ollama && start "" /b ollama serve');
    expect(opts).toEqual({ shell: true, windowsHide: true, stdio: 'ignore' });
    expect(opts).not.toHaveProperty('detached');
  });

  it('stays quiet when the shell hands ollama off', () => {
    const h: Handlers = {};
    const log = vi.fn();
    startOllamaServe(() => fakeChild(h), log);
    h.exit?.(0);
    expect(log).not.toHaveBeenCalled();
  });

  it('logs a non-zero shell exit (ollama is not on PATH)', () => {
    const h: Handlers = {};
    const log = vi.fn();
    startOllamaServe(() => fakeChild(h), log);
    h.exit?.(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('exit code 1'));
  });

  it('logs a spawn error event and a throwing spawn instead of throwing', () => {
    const h: Handlers = {};
    const log = vi.fn();
    startOllamaServe(() => fakeChild(h), log);
    h.error?.(new Error('spawn cmd.exe ENOENT'));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('ENOENT'));
    expect(() =>
      startOllamaServe(() => {
        throw new Error('boom');
      }, log)
    ).not.toThrow();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('boom'));
  });

  it('with a full path quotes it and skips the PATH lookup', () => {
    const spawn = vi.fn((_cmd: string, _opts: object) => fakeChild());
    startOllamaServe(spawn, () => {}, 'C:\\Program Files\\x\\ollama.exe');
    const [cmd, opts] = spawn.mock.calls[0]!;
    expect(cmd).toBe('start "" /b "C:\\Program Files\\x\\ollama.exe" serve');
    expect(cmd).not.toContain('where');
    expect(opts).toEqual({ shell: true, windowsHide: true, stdio: 'ignore' });
  });

  it('without a path (null) keeps the PATH form', () => {
    const spawn = vi.fn((_cmd: string, _opts: object) => fakeChild());
    startOllamaServe(spawn, () => {}, null);
    expect(spawn.mock.calls[0]![0]).toBe('where /q ollama && start "" /b ollama serve');
  });
});

describe('listModels', () => {
  const serve = (handler: (url: string) => [number, string]) =>
    new Promise<{ host: string; close(): void }>((resolve) => {
      const server = createServer((req, res) => {
        const [status, body] = handler(req.url ?? '');
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(body);
      });
      server.listen(0, '127.0.0.1', () =>
        resolve({ host: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() })
      );
    });

  it('names from /api/tags', async () => {
    const srv = await serve((url) =>
      url === '/api/tags' ? [200, JSON.stringify({ models: [{ name: 'ornith-1.5:9b', model: 'ornith-1.5:9b' }, { name: 'llama3.2:latest' }] })] : [404, '{}']
    );
    try {
      expect(await listModels(srv.host)).toEqual(['ornith-1.5:9b', 'llama3.2:latest']);
    } finally {
      srv.close();
    }
  });

  it('an error answer or no Ollama gives an empty list', async () => {
    const srv = await serve(() => [500, 'oops']);
    try {
      expect(await listModels(srv.host)).toEqual([]);
    } finally {
      srv.close();
    }
    expect(await listModels('http://127.0.0.1:9')).toEqual([]);
  });
});

describe('findOllamaExe', () => {
  it('finds the per-user install', () => {
    const env = { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' };
    const want = 'C:\\Users\\u\\AppData\\Local\\Programs\\Ollama\\ollama.exe';
    expect(findOllamaExe(env, (p) => p === want)).toBe(want);
    expect(findOllamaExe(env, () => false)).toBeNull();
    expect(findOllamaExe({}, () => true)).toBeNull();
  });
});

describe('ollama', () => {
  it('does not start serve when Ollama already answers', async () => {
    const start = vi.fn();
    expect(await ensureOllama({ ping: async () => true, startServe: start })).toBe(true);
    expect(start).not.toHaveBeenCalled();
  });
  it('starts serve once and waits until it answers', async () => {
    let n = 0;
    const start = vi.fn();
    expect(await ensureOllama({ ping: async () => ++n > 3, startServe: start, intervalMs: 1 })).toBe(true);
    expect(start).toHaveBeenCalledTimes(1);
  });
  it('gives up after the timeout', async () =>
    expect(await ensureOllama({ ping: async () => false, startServe: () => {}, timeoutMs: 20, intervalMs: 5 })).toBe(false));
  it('maps a closed port to BrainError unreachable', async () => {
    const chat = createOllamaChat({ host: 'http://127.0.0.1:1', model: 'x', keepAlive: '1m', disableThinking: false });
    await expect(collect(chat([{ role: 'user', content: 'hi' }], new AbortController().signal))).rejects.toMatchObject({
      code: 'unreachable',
    });
  });
  it('cancels the request when aborted before response headers arrive', async () => {
    let closed!: () => void;
    const closedP = new Promise<void>((r) => (closed = r));
    const server = createServer((req) => {
      req.on('close', closed); // never respond: headers stay pending
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      const { port } = server.address() as AddressInfo;
      const chat = createOllamaChat({ host: `http://127.0.0.1:${port}`, model: 'x', keepAlive: '1m', disableThinking: false });
      const ac = new AbortController();
      const run = collect(chat([{ role: 'user', content: 'hi' }], ac.signal));
      await new Promise((r) => setTimeout(r, 100));
      ac.abort();
      expect(await run).toEqual([]);
      await closedP;
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
  it.skipIf(!process.env.OLLAMA_MODEL)('streams text from the real model', async () => {
    const s = loadSettings('config/settings.json');
    const chat = createOllamaChat({ ...s.ollama, model: process.env.OLLAMA_MODEL! });
    const out = await collect(chat([{ role: 'user', content: 'Say hi.' }], new AbortController().signal));
    expect(out.map((c) => (c.type === 'text' ? c.delta : '')).join('').length).toBeGreaterThan(0);
  });
});
