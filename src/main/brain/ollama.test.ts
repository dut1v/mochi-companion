import { describe, it, expect, vi } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ensureOllama, createOllamaChat, warmUpModel, isModelLoaded, unloadModel } from './ollama';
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
    expect(generate).toHaveBeenCalledWith({ model: 'm', prompt: '', keep_alive: '30m' });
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
    expect(out.join('').length).toBeGreaterThan(0);
  });
});
