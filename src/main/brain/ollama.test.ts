import { describe, it, expect, vi } from 'vitest';
import { ensureOllama, createOllamaChat } from './ollama';
import { loadSettings } from '../../shared/settings';

const collect = async <T>(it: AsyncIterable<T>) => {
  const out: T[] = [];
  for await (const e of it) out.push(e);
  return out;
};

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
  it.skipIf(!process.env.OLLAMA_MODEL)('streams text from the real model', async () => {
    const s = loadSettings('config/settings.json');
    const chat = createOllamaChat({ ...s.ollama, model: process.env.OLLAMA_MODEL! });
    const out = await collect(chat([{ role: 'user', content: 'Say hi.' }], new AbortController().signal));
    expect(out.join('').length).toBeGreaterThan(0);
  });
});
