import { existsSync, renameSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export interface StoredMessage { id: number; role: 'user' | 'assistant'; content: string; at: number }
export interface Summary { id: number; text: string; uptoId: number; at: number }
export interface Fact { id: number; text: string; at: number }
export type ReminderKind = 'timer' | 'reminder';
export interface Reminder { id: number; kind: ReminderKind; text: string; dueAt: number; createdAt: number; doneAt: number | null }

export interface MemoryStore {
  readonly persistent: boolean; // false: working in memory only
  addMessage(role: 'user' | 'assistant', content: string, at: number): number;
  /** The user line and the assistant line in one transaction: both or neither. */
  addExchange(user: string, assistant: string, at: number): void;
  recentMessages(limit: number): StoredMessage[]; // ascending id
  unsummarized(): StoredMessage[]; // id > uptoId of the last summary
  addSummary(text: string, uptoId: number, at: number): void;
  recentSummaries(limit: number): Summary[]; // oldest -> newest
  facts(): Fact[];
  addFact(text: string, at: number): Fact | 'full' | 'duplicate';
  removeFact(id: number): boolean;
  addReminder(kind: ReminderKind, text: string, dueAt: number, createdAt: number): Reminder;
  activeReminders(): Reminder[]; // doneAt null, by dueAt
  completeReminder(id: number, at: number): boolean; // also used for cancel
  close(): void;
}

export const MAX_FACTS = 30;
const SCHEMA_VERSION = 1;

class NewerVersionError extends Error {}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS summaries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  upto_id INTEGER NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS facts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  due_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  done_at INTEGER
);
PRAGMA user_version = 1;
`;

type Row = Record<string, unknown>;

function msg(r: Row): StoredMessage {
  return { id: Number(r.id), role: r.role as 'user' | 'assistant', content: String(r.content), at: Number(r.at) };
}
function reminder(r: Row): Reminder {
  return {
    id: Number(r.id),
    kind: r.kind as ReminderKind,
    text: String(r.text),
    dueAt: Number(r.due_at),
    createdAt: Number(r.created_at),
    doneAt: r.done_at === null || r.done_at === undefined ? null : Number(r.done_at),
  };
}

function openDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  try {
    // Before anything that writes: a file from a newer version must stay exactly as it is.
    const version = Number(Object.values((db.prepare('PRAGMA user_version').get() as Row | undefined) ?? { v: 0 })[0]);
    if (version > SCHEMA_VERSION) throw new NewerVersionError('database is from a newer version');
    const check = db.prepare('PRAGMA integrity_check').get() as Row | undefined;
    if (!check || Object.values(check)[0] !== 'ok') throw new Error('database is corrupt (integrity check failed)');
    if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
    db.exec(SCHEMA);
    return db;
  } catch (err) {
    try { db.close(); } catch { /* already unusable */ }
    throw err;
  }
}

function build(db: DatabaseSync, persistent: boolean): MemoryStore {
  const insMsg = db.prepare('INSERT INTO messages (role, content, at) VALUES (?, ?, ?)');
  const recent = db.prepare('SELECT * FROM (SELECT * FROM messages ORDER BY id DESC LIMIT ?) ORDER BY id ASC');
  const lastUpto = db.prepare('SELECT upto_id FROM summaries ORDER BY id DESC LIMIT 1');
  const afterId = db.prepare('SELECT * FROM messages WHERE id > ? ORDER BY id ASC');
  const insSum = db.prepare('INSERT INTO summaries (text, upto_id, at) VALUES (?, ?, ?)');
  const recentSum = db.prepare('SELECT * FROM (SELECT * FROM summaries ORDER BY id DESC LIMIT ?) ORDER BY id ASC');
  const allFacts = db.prepare('SELECT * FROM facts ORDER BY id ASC');
  const insFact = db.prepare('INSERT INTO facts (text, at) VALUES (?, ?)');
  const delFact = db.prepare('DELETE FROM facts WHERE id = ?');
  const insRem = db.prepare('INSERT INTO reminders (kind, text, due_at, created_at) VALUES (?, ?, ?, ?)');
  const activeRem = db.prepare('SELECT * FROM reminders WHERE done_at IS NULL ORDER BY due_at ASC, id ASC');
  const doneRem = db.prepare('UPDATE reminders SET done_at = ? WHERE id = ? AND done_at IS NULL');

  const facts = (): Fact[] =>
    (allFacts.all() as Row[]).map((r) => ({ id: Number(r.id), text: String(r.text), at: Number(r.at) }));

  return {
    persistent,
    addMessage(role, content, at) {
      return Number(insMsg.run(role, content, at).lastInsertRowid);
    },
    addExchange(user, assistant, at) {
      db.exec('BEGIN');
      try {
        insMsg.run('user', user, at);
        insMsg.run('assistant', assistant, at);
        db.exec('COMMIT');
      } catch (e) {
        try { db.exec('ROLLBACK'); } catch { /* nothing to roll back */ }
        throw e;
      }
    },
    recentMessages(limit) {
      return (recent.all(limit) as Row[]).map(msg);
    },
    unsummarized() {
      const last = lastUpto.get() as Row | undefined;
      return (afterId.all(last ? Number(last.upto_id) : 0) as Row[]).map(msg);
    },
    addSummary(text, uptoId, at) {
      insSum.run(text, uptoId, at);
    },
    recentSummaries(limit) {
      return (recentSum.all(limit) as Row[]).map((r) => ({
        id: Number(r.id), text: String(r.text), uptoId: Number(r.upto_id), at: Number(r.at),
      }));
    },
    facts,
    addFact(text, at) {
      const norm = text.trim().toLowerCase();
      const existing = facts();
      if (existing.some((f) => f.text.trim().toLowerCase() === norm)) return 'duplicate';
      if (existing.length >= MAX_FACTS) return 'full';
      const id = Number(insFact.run(text.trim(), at).lastInsertRowid);
      return { id, text: text.trim(), at };
    },
    removeFact(id) {
      return Number(delFact.run(id).changes) > 0;
    },
    addReminder(kind, text, dueAt, createdAt) {
      const id = Number(insRem.run(kind, text, dueAt, createdAt).lastInsertRowid);
      return { id, kind, text, dueAt, createdAt, doneAt: null };
    },
    activeReminders() {
      return (activeRem.all() as Row[]).map(reminder);
    },
    completeReminder(id, at) {
      return Number(doneRem.run(at, id).changes) > 0;
    },
    close() {
      try { db.close(); } catch { /* already closed */ }
    },
  };
}

const CORRUPT = /not a database|malformed|corrupt/i;

/** A corrupt file is kept (never deleted) under a new name, with its WAL/SHM leftovers. */
function moveAside(path: string): void {
  const stamp = `.broken-${Date.now()}`;
  // Sidecars first: if one rename fails, the main file is still in place and no stale WAL sits next to a fresh DB.
  for (const ext of ['-wal', '-shm']) if (existsSync(path + ext)) renameSync(path + ext, path + stamp + ext);
  renameSync(path, path + stamp);
}

export function openMemoryStore(path: string, log: (line: string) => void): MemoryStore {
  try {
    return build(openDb(path), true);
  } catch (err) {
    const m = err instanceof Error ? err.message : String(err);
    if (err instanceof NewerVersionError) {
      log('[memory] database is from a newer version, using memory only');
    } else if (path !== ':memory:' && CORRUPT.test(m)) {
      try {
        moveAside(path);
        const db = openDb(path);
        log('[memory] database was broken, moved aside and started fresh');
        return build(db, true);
      } catch (e2) {
        log(`[memory] database unavailable, using memory only: ${e2 instanceof Error ? e2.message : String(e2)}`);
      }
    } else {
      log(`[memory] database unavailable, using memory only: ${m}`);
    }
    return build(openDb(':memory:'), false);
  }
}
