import { describe, expect, it } from 'vitest';
import { ToolRegistry, type ToolContext, type ToolDef } from './registry';

const ctx: ToolContext = { signal: new AbortController().signal, now: () => 0 };
const ok = { ok: true, text: 'done', followUp: false };

function def(over: Partial<ToolDef> = {}): ToolDef {
  return {
    name: 'echo',
    description: 'Echo it',
    params: { properties: { text: { type: 'string', description: 'Text', minLength: 1 } }, required: ['text'] },
    run: async () => ok,
    ...over,
  };
}

describe('ToolRegistry', () => {
  it('exposes schemas', () => {
    const r = new ToolRegistry([def()], () => {});
    expect(r.schemas()).toEqual([
      {
        name: 'echo',
        description: 'Echo it',
        parameters: { type: 'object', required: ['text'], properties: { text: { type: 'string', description: 'Text', minLength: 1 } } },
      },
    ]);
  });
  it('runs a tool with validated args', async () => {
    let got: unknown;
    const r = new ToolRegistry([def({ run: async (a) => ((got = a), ok) })], () => {});
    expect(await r.call({ name: 'echo', args: { text: ' hi ' } }, ctx)).toEqual(ok);
    expect(got).toEqual({ text: 'hi' });
  });
  it('unknown tool and bad args become results, not exceptions', async () => {
    const r = new ToolRegistry([def()], () => {});
    expect(await r.call({ name: 'nope', args: {} }, ctx)).toEqual({ ok: false, text: 'Unknown tool nope.', followUp: true });
    expect(await r.call({ name: 'echo', args: {} }, ctx)).toEqual({ ok: false, text: 'Bad arguments: missing text', followUp: true });
  });
  it('an unknown tool name is never logged (the model may have invented text)', async () => {
    const logs: string[] = [];
    const r = new ToolRegistry([def()], (l) => logs.push(l));
    await r.call({ name: 'secret-invented-name', args: {} }, ctx);
    expect(logs).toEqual(['[tool] (unknown) → error']);
  });
  it('a throwing or slow tool becomes a failed result', async () => {
    const r = new ToolRegistry(
      [
        def({ name: 'boom', params: { properties: {}, required: [] }, run: async () => { throw new Error('kaput'); } }),
        def({ name: 'slow', params: { properties: {}, required: [] }, timeoutMs: 20, run: () => new Promise(() => {}) }),
        def({
          name: 'late',
          params: { properties: {}, required: [] },
          timeoutMs: 20,
          run: () => new Promise((_, rej) => setTimeout(() => rej(new Error('late')), 60)),
        }),
      ],
      () => {},
    );
    expect(await r.call({ name: 'boom', args: {} }, ctx)).toEqual({ ok: false, text: 'boom failed: kaput', followUp: true });
    const slow = await r.call({ name: 'slow', args: {} }, ctx);
    expect(slow.ok).toBe(false);
    expect(slow.text).toMatch(/^slow failed: /);
    const late = await r.call({ name: 'late', args: {} }, ctx);
    expect(late.ok).toBe(false);
    await new Promise((res) => setTimeout(res, 100)); // late rejection must not be unhandled
  });
  it('logs only the name and the outcome', async () => {
    const lines: string[] = [];
    const r = new ToolRegistry([def()], (l) => lines.push(l));
    await r.call({ name: 'echo', args: { text: 'secret-value' } }, ctx);
    await r.call({ name: 'echo', args: {} }, ctx);
    expect(lines).toEqual(['[tool] echo → ok', '[tool] echo → error']);
  });
});
