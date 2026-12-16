import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_FACTS, openMemoryStore } from './memory-store';

describe('memory store', () => {
  let tmp: string;
  let file: string;
  const log = vi.fn();
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'neko-mem-'));
    file = join(tmp, 'memory.sqlite');
    log.mockClear();
  });

  it('keeps messages across reopen', () => {
    const s = openMemoryStore(file, log);
    expect(s.persistent).toBe(true);
    s.addMessage('user', 'hi', 1);
    s.addMessage('assistant', '[happy] hey', 2);
    s.close();
    const s2 = openMemoryStore(file, log);
    expect(s2.recentMessages(20).map((m) => m.content)).toEqual(['hi', '[happy] hey']);
    s2.close();
  });

  it('recentMessages returns the newest N in order', () => {
    const s = openMemoryStore(file, log);
    for (let i = 1; i <= 25; i++) s.addMessage('user', `m${i}`, i);
    const got = s.recentMessages(20).map((m) => m.content);
    expect(got).toHaveLength(20);
    expect(got[0]).toBe('m6');
    expect(got[19]).toBe('m25');
    s.close();
  });

  it('summaries mark what is summarized', () => {
    const s = openMemoryStore(file, log);
    const ids = [1, 2, 3, 4, 5].map((i) => s.addMessage('user', `m${i}`, i));
    s.addSummary('S', ids[2], 10);
    expect(s.unsummarized().map((m) => m.content)).toEqual(['m4', 'm5']);
    expect(s.recentSummaries(3).map((x) => x.text)).toEqual(['S']);
    s.addSummary('T', ids[4], 11);
    expect(s.recentSummaries(1).map((x) => x.text)).toEqual(['T']);
    expect(s.recentSummaries(3).map((x) => x.text)).toEqual(['S', 'T']);
    expect(s.unsummarized()).toEqual([]);
    s.close();
  });

  it('facts: max 30, duplicates refused, remove by id', () => {
    const s = openMemoryStore(file, log);
    const f = s.addFact('Likes tea', 1);
    expect(typeof f).toBe('object');
    expect(s.addFact('  likes TEA ', 2)).toBe('duplicate');
    for (let i = 1; i < MAX_FACTS; i++) expect(typeof s.addFact(`fact ${i}`, i)).toBe('object');
    expect(s.facts()).toHaveLength(MAX_FACTS);
    expect(s.addFact('one too many', 99)).toBe('full');
    const id = (f as { id: number }).id;
    expect(s.removeFact(id)).toBe(true);
    expect(s.removeFact(id)).toBe(false);
    expect(s.facts()).toHaveLength(MAX_FACTS - 1);
    s.close();
  });

  it('reminders: active ones by due time, complete hides them', () => {
    const s = openMemoryStore(file, log);
    const a = s.addReminder('timer', 'late', 200, 1);
    const b = s.addReminder('reminder', 'early', 100, 2);
    expect(s.activeReminders().map((r) => r.text)).toEqual(['early', 'late']);
    expect(a.doneAt).toBeNull();
    expect(s.completeReminder(b.id, 150)).toBe(true);
    expect(s.completeReminder(b.id, 151)).toBe(false);
    expect(s.activeReminders().map((r) => r.id)).toEqual([a.id]);
    s.close();
  });

  it('a broken file falls back to memory and logs', () => {
    writeFileSync(file, 'not a database');
    const s = openMemoryStore(file, log);
    expect(s.persistent).toBe(false);
    expect(log.mock.calls.some((c) => String(c[0]).includes('database unavailable'))).toBe(true);
    expect(typeof s.addFact('x', 1)).toBe('object');
    s.close();
  });

  it('values with quotes and Cyrillic survive', () => {
    const s = openMemoryStore(file, log);
    const text = `it's "fine" — привет`;
    s.addMessage('user', text, 1);
    expect(s.recentMessages(5)[0].content).toBe(text);
    s.close();
  });
  it('addExchange stores both messages, or none when one insert fails', () => {
    const s = openMemoryStore(file, log);
    s.addExchange('hi', '[happy] hey', 5);
    expect(s.recentMessages(5).map((m) => m.content)).toEqual(['hi', '[happy] hey']);
    expect(() => s.addExchange('lost', null as unknown as string, 6)).toThrow();
    expect(s.recentMessages(5)).toHaveLength(2);
    s.addExchange('again', 'ok', 7); // the connection is usable after the rollback
    expect(s.recentMessages(5)).toHaveLength(4);
    s.close();
  });
});
