import { describe, expect, it } from 'vitest';
import { createHelperClient, HelperError } from './helper-client';

const HEALTH = {
  service: 'neko-helper',
  version: 1,
  tts: { ready: true, error: null },
  stt: { ready: true, device: 'cuda', model: 'medium', error: null }
};

function fakeFetch(res: Response | Error) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (res instanceof Error) throw res;
    return res;
  }) as unknown as typeof fetch;
  return { fn, calls };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('helper client', () => {
  it('health returns the body of a neko helper', async () => {
    const f = fakeFetch(json(HEALTH));
    expect(await createHelperClient('http://127.0.0.1:8765', f.fn).health()).toEqual(HEALTH);
    expect(f.calls[0].url).toBe('http://127.0.0.1:8765/health');
  });
  it('health returns null for another service', async () => {
    const f = fakeFetch(json({ service: 'other' }));
    expect(await createHelperClient('http://127.0.0.1:8765', f.fn).health()).toBeNull();
  });
  it('health returns null when fetch rejects', async () => {
    const f = fakeFetch(new Error('ECONNREFUSED'));
    expect(await createHelperClient('http://127.0.0.1:8765', f.fn).health()).toBeNull();
  });
  it('tts posts json and returns the wav bytes', async () => {
    const f = fakeFetch(new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    const ac = new AbortController();
    const out = await createHelperClient('http://127.0.0.1:8765', f.fn).tts(
      { text: 'Hi.', voice: 'af_heart', speed: 1 },
      ac.signal
    );
    expect(out).toBeInstanceOf(Uint8Array);
    expect(Array.from(out)).toEqual([1, 2, 3]);
    const { url, init } = f.calls[0];
    expect(url).toBe('http://127.0.0.1:8765/tts');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['content-type']).toBe('application/json');
    expect(init?.body).toBe('{"text":"Hi.","voice":"af_heart","speed":1}');
    expect(init?.signal).toBe(ac.signal);
  });
  it('tts throws HelperError with the server message', async () => {
    const f = fakeFetch(json({ error: 'unknown voice: x' }, 400));
    const p = createHelperClient('http://127.0.0.1:8765', f.fn).tts(
      { text: 'Hi.', voice: 'x', speed: 1 },
      new AbortController().signal
    );
    await expect(p).rejects.toBeInstanceOf(HelperError);
    await expect(p).rejects.toMatchObject({ status: 400, message: 'unknown voice: x' });
  });
  it('stt posts raw bytes', async () => {
    const result = { text: 'hello', language: 'en', ms: 120 };
    const f = fakeFetch(json(result));
    const audio = new Uint8Array([9, 8, 7]);
    const out = await createHelperClient('http://127.0.0.1:8765', f.fn).stt(audio, new AbortController().signal);
    expect(out).toEqual(result);
    const { url, init } = f.calls[0];
    expect(url).toBe('http://127.0.0.1:8765/stt');
    expect((init?.headers as Record<string, string>)['content-type']).toBe('application/octet-stream');
    expect(init?.body).toBe(audio);
  });
  it('sttUnload posts without an Origin header', async () => {
    const f = fakeFetch(json({ loaded: false }));
    expect(await createHelperClient('http://127.0.0.1:8765', f.fn).sttUnload()).toBe(true);
    const { url, init } = f.calls[0];
    expect(url).toBe('http://127.0.0.1:8765/stt/unload');
    expect(init?.method).toBe('POST');
    const headers = Object.keys((init?.headers as Record<string, string> | undefined) ?? {}).map((h) => h.toLowerCase());
    expect(headers).not.toContain('origin');
  });
  it('sttLoad posts to /stt/load', async () => {
    const f = fakeFetch(json({ loaded: true }));
    expect(await createHelperClient('http://127.0.0.1:8765', f.fn).sttLoad()).toBe(true);
    expect(f.calls[0].url).toBe('http://127.0.0.1:8765/stt/load');
    expect(f.calls[0].init?.method).toBe('POST');
  });
  it('sttLoad is false on 503 or a network error', async () => {
    const c503 = createHelperClient('http://127.0.0.1:8765', fakeFetch(json({ error: 'stt not available' }, 503)).fn);
    expect(await c503.sttLoad()).toBe(false);
    expect(await c503.sttUnload()).toBe(false);
    const down = createHelperClient('http://127.0.0.1:8765', fakeFetch(new Error('ECONNREFUSED')).fn);
    expect(await down.sttLoad()).toBe(false);
    expect(await down.sttUnload()).toBe(false);
  });
});
