import { describe, expect, it } from 'vitest';
import { openMemoryStore, MAX_FACTS } from '../memory/memory-store';
import { factTools } from './facts';
import type { ToolContext } from './registry';

const ctx: ToolContext = { signal: new AbortController().signal, now: () => 1000 };

function setup() {
  const store = openMemoryStore(':memory:', () => {});
  const tools = factTools(store);
  const run = (name: string, args: Record<string, string | number>) => tools.find((t) => t.name === name)!.run(args, ctx);
  return { store, run };
}

describe('fact tools', () => {
  it('exposes remember and forget', () => {
    expect(factTools(openMemoryStore(':memory:', () => {})).map((t) => t.name)).toEqual(['remember', 'forget']);
  });

  it('remembers, spots duplicates and collapses whitespace', async () => {
    const { store, run } = setup();
    expect(await run('remember', { fact: 'Likes\n tea' })).toEqual({ ok: true, text: 'Remembered.', followUp: false });
    expect(store.facts().map((f) => f.text)).toEqual(['Likes tea']);
    expect(await run('remember', { fact: 'Likes tea' })).toEqual({ ok: true, text: 'I already know that.', followUp: false });
  });

  it('refuses when memory is full', async () => {
    const { store, run } = setup();
    for (let i = 0; i < MAX_FACTS; i++) store.addFact(`fact number ${i}`, 1);
    const r = await run('remember', { fact: 'one more fact' });
    expect(r.ok).toBe(false);
    expect(r.text).toBe('My memory is full (30 facts). Ask which one to forget.');
  });

  it('forgets by id, by text, and reports ambiguity', async () => {
    const { store, run } = setup();
    const a = store.addFact('Likes tea', 1) as { id: number };
    const b = store.addFact('Likes green tea', 1) as { id: number };
    store.addFact('Has a dog', 1);
    expect((await run('forget', { fact: 'has A DOG' })).ok).toBe(true);
    expect(store.facts()).toHaveLength(2);
    const amb = await run('forget', { fact: 'has a' }); // already gone: nothing left
    expect(amb.ok).toBe(false);
    store.addFact('Likes green tea', 1);
    store.addFact('Likes green tea too', 1);
    const many = await run('forget', { fact: 'green' });
    expect(many.ok).toBe(false);
    expect(many.text).toMatch(/^Which one\? #\d+ Likes green tea; #\d+ Likes green tea too$/);
    expect((await run('forget', { fact: `#${a.id}` })).ok).toBe(true);
    expect(store.facts().some((f) => f.id === a.id)).toBe(false);
    expect(b.id).toBeGreaterThan(0);
  });

  it('exact match beats substring matches', async () => {
    const { store, run } = setup();
    store.addFact('Likes tea', 1);
    store.addFact('Likes green tea', 1);
    expect((await run('forget', { fact: 'likes tea' })).ok).toBe(true);
    expect(store.facts().map((f) => f.text)).toEqual(['Likes green tea']);
  });

  it('errors when nothing matches', async () => {
    const { run } = setup();
    expect(await run('forget', { fact: 'nothing' })).toMatchObject({ ok: false, text: "I don't remember anything like that." });
    expect(await run('forget', { fact: '#99' })).toMatchObject({ ok: false, text: "I don't remember anything like that." });
  });
});
