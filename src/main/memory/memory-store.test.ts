import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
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

  it('a corrupt file is moved aside (kept) and a fresh persistent database takes its place', () => {
    writeFileSync(file, 'not a database, just text');
    const s = openMemoryStore(file, log);
    expect(s.persistent).toBe(true);
    const aside = readdirSync(tmp).filter((f) => f.startsWith('memory.sqlite.broken-'));
    expect(aside).toHaveLength(1);
    expect(readFileSync(join(tmp, aside[0]), 'utf8')).toBe('not a database, just text');
    expect(log).toHaveBeenCalledWith('[memory] database was broken, moved aside and started fresh');
    s.addFact('x', 1);
    s.close();
    const again = openMemoryStore(file, log); // the fresh file really persists
    expect(again.persistent).toBe(true);
    expect(again.facts()).toHaveLength(1);
    again.close();
  });

  it('damaged pages with an intact header: moved aside, fresh persistent store', () => {
    const db = new DatabaseSync(file);
    db.exec('CREATE TABLE messages (id INTEGER PRIMARY KEY, content TEXT NOT NULL); CREATE INDEX ix ON messages(content);');
    const ins = db.prepare('INSERT INTO messages (content) VALUES (?)');
    db.exec('BEGIN');
    for (let i = 0; i < 2000; i++) ins.run('message number ' + i + ' ' + 'x'.repeat(100));
    db.exec('COMMIT');
    db.close();
    const buf = readFileSync(file);
    buf.fill(0x41, Math.floor(buf.length / 2), Math.floor(buf.length / 2) + 4096);
    writeFileSync(file, buf);
    const s = openMemoryStore(file, log);
    expect(s.persistent).toBe(true);
    expect(readdirSync(tmp).filter((f) => f.startsWith('memory.sqlite.broken-'))).toHaveLength(1);
    expect(log).toHaveBeenCalledWith('[memory] database was broken, moved aside and started fresh');
    s.close();
  });

  it('a database from a newer version is left untouched and memory-only is used', () => {
    const db = new DatabaseSync(file);
    db.exec('CREATE TABLE future (x); INSERT INTO future VALUES (1); PRAGMA user_version = 5;');
    db.close();
    const before = readFileSync(file);
    const s = openMemoryStore(file, log);
    expect(s.persistent).toBe(false);
    expect(log).toHaveBeenCalledWith('[memory] database is from a newer version, using memory only');
    s.close();
    expect(readFileSync(file).equals(before)).toBe(true);
    expect(readdirSync(tmp)).toEqual(['memory.sqlite']);
    expect(existsSync(file)).toBe(true);
  });

  it('a newer version means anything above 2', () => {
    const db = new DatabaseSync(file);
    db.exec('CREATE TABLE future (x); PRAGMA user_version = 3;');
    db.close();
    const before = readFileSync(file);
    const s = openMemoryStore(file, log);
    expect(s.persistent).toBe(false);
    s.close();
    expect(readFileSync(file).equals(before)).toBe(true);
  });

  it('a version 1 file is migrated in place and old rows have no tools', () => {
    const db = new DatabaseSync(file);
    db.exec(
      'CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, content TEXT NOT NULL, at INTEGER NOT NULL);' +
        'CREATE TABLE summaries (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, upto_id INTEGER NOT NULL, at INTEGER NOT NULL);' +
        'CREATE TABLE facts (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, at INTEGER NOT NULL);' +
        'CREATE TABLE reminders (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, text TEXT NOT NULL, due_at INTEGER NOT NULL, created_at INTEGER NOT NULL, done_at INTEGER);' +
        "INSERT INTO messages (role, content, at) VALUES ('user', 'old', 1), ('assistant', '[happy] old reply', 1); PRAGMA user_version = 1;",
    );
    db.close();
    const s = openMemoryStore(file, log);
    expect(s.persistent).toBe(true);
    expect(s.recentMessages(10).map((m) => [m.content, m.tools])).toEqual([['old', undefined], ['[happy] old reply', undefined]]);
    s.addExchange('new', '[happy] r', 2, [{ name: 'open_app', args: { name: 'X' }, result: 'Opened.' }]);
    s.close();
    const check = new DatabaseSync(file);
    expect(Object.values(check.prepare('PRAGMA user_version').get() as object)[0]).toBe(2);
    check.close();
  });

  it('tools round-trip on the assistant row, results cut to 300 chars', () => {
    const s = openMemoryStore(':memory:', log);
    s.addExchange('u', '[happy] a', 1, [
      { name: 'open_url', args: { url: 'https://youtube.com' }, result: 'x'.repeat(500) },
      { name: 'media_control', args: { action: 'next' }, result: 'Done.' },
    ]);
    s.addExchange('plain', '[neutral] b', 2, []);
    const m = s.recentMessages(10);
    expect(m[0].tools).toBeUndefined();
    expect(m[1].tools).toEqual([
      { name: 'open_url', args: { url: 'https://youtube.com' }, result: 'x'.repeat(300) },
      { name: 'media_control', args: { action: 'next' }, result: 'Done.' },
    ]);
    expect(m[3].tools).toBeUndefined();
    expect(s.unsummarized()[1].tools).toHaveLength(2);
    s.close();
  });

  it('malformed tools JSON means no tools and never throws', () => {
    const s = openMemoryStore(file, log);
    s.addExchange('u', 'a', 1);
    s.close();
    const db = new DatabaseSync(file);
    db.exec("UPDATE messages SET tools = '{not json' WHERE role = 'assistant'");
    db.exec("INSERT INTO messages (role, content, at, tools) VALUES ('assistant', 'b', 2, '{\"a\":1}')");
    db.close();
    const s2 = openMemoryStore(file, log);
    expect(s2.recentMessages(10).map((m) => m.tools)).toEqual([undefined, undefined, undefined]);
    s2.close();
  });

  it('a read-only or otherwise unusable path stays memory-only without moving anything', () => {
    const s = openMemoryStore(join(tmp, 'no-such-dir', 'memory.sqlite'), log);
    expect(s.persistent).toBe(false);
    expect(log.mock.calls.some((c) => String(c[0]).includes('database unavailable'))).toBe(true);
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
  it('clearConversation deletes messages and summaries, keeps facts and reminders', () => {
    const s = openMemoryStore(':memory:', log);
    s.addExchange('hi', 'hey', 1);
    s.addSummary('sum', 2, 3);
    s.addFact('Likes tea', 4);
    s.addReminder('timer', 'tea', 10, 5);
    s.clearConversation();
    expect(s.recentMessages(20)).toEqual([]);
    expect(s.recentSummaries(5)).toEqual([]);
    expect(s.unsummarized()).toEqual([]);
    expect(s.facts().map((f) => f.text)).toEqual(['Likes tea']);
    expect(s.activeReminders()).toHaveLength(1);
    s.addExchange('again', 'ok', 6); // the store keeps working
    expect(s.counts()).toEqual({ messages: 2, facts: 1 });
    s.close();
  });

  it('clearFacts deletes facts only; counts reflect both', () => {
    const s = openMemoryStore(':memory:', log);
    s.addExchange('hi', 'hey', 1);
    s.addFact('a', 2);
    s.addFact('b', 3);
    s.addReminder('reminder', 'x', 10, 5);
    expect(s.counts()).toEqual({ messages: 2, facts: 2 });
    s.clearFacts();
    expect(s.counts()).toEqual({ messages: 2, facts: 0 });
    expect(s.activeReminders()).toHaveLength(1);
    s.close();
  });
});

describe('whose chat it is', () => {
  let file: string;
  beforeEach(() => {
    file = join(mkdtempSync(join(tmpdir(), 'neko-mem-')), 'memory.sqlite');
  });
  const never = (l: string): void => expect.unreachable(l);

  it('nobody has started one in a new or an older database; it survives a reopen', () => {
    const s = openMemoryStore(file, never);
    expect(s.chat()).toBeNull();
    s.addMessage('user', 'hi', 1);
    s.startChat('kuudere', s.lastMessageId());
    s.startChat('deredere', s.lastMessageId());
    s.close();
    const again = openMemoryStore(file, never);
    expect(again.chat()).toEqual({ who: 'deredere', afterId: 1 });
    again.close();
  });

  it('recentMessages only takes what was said after the start', () => {
    const s = openMemoryStore(':memory:', never);
    expect(s.lastMessageId()).toBe(0);
    for (const t of ['a', 'b', 'c', 'd']) s.addMessage('user', t, 1);
    expect(s.recentMessages(20, 2).map((m) => m.content)).toEqual(['c', 'd']);
    expect(s.recentMessages(1, 2).map((m) => m.content)).toEqual(['d']);
    expect(s.recentMessages(20)).toHaveLength(4);
  });

  it('an older Mochi can still open the file: the version stays 2', () => {
    const s = openMemoryStore(file, never);
    s.startChat('kuudere', 0);
    s.close();
    const db = new DatabaseSync(file);
    expect(Object.values(db.prepare('PRAGMA user_version').get() as object)[0]).toBe(2);
    db.close();
  });
});
