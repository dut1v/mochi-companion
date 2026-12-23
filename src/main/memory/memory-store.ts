import { existsSync, renameSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { ToolRecord } from '../../shared/types';

export interface StoredMessage { id: number; role: 'user' | 'assistant'; content: string; at: number; tools?: ToolRecord[] }
export interface Summary { id: number; text: string; uptoId: number; at: number }
export interface Fact { id: number; text: string; at: number }
/** Who she is in the chat that goes on, and the last message from before it. */
export interface Chat { who: string; afterId: number }
export type ReminderKind = 'timer' | 'reminder';
export interface Reminder { id: number; kind: ReminderKind; text: string; dueAt: number; createdAt: number; doneAt: number | null }

export interface MemoryStore {
  readonly persistent: boolean; // false: working in memory only
  addMessage(role: 'user' | 'assistant', content: string, at: number): number;
  /** The user line and the assistant line in one transaction: both or neither. */
  addExchange(user: string, assistant: string, at: number, tools?: ToolRecord[]): void;
  recentMessages(limit: number, afterId?: number): StoredMessage[]; // ascending id
  lastMessageId(): number; // 0: none
  chat(): Chat | null;
  startChat(who: string, afterId: number): void;
  unsummarized(): StoredMessage[]; // id > uptoId of the last summary
  addSummary(text: string, uptoId: number, at: number): void;
  recentSummaries(limit: number): Summary[]; // oldest -> newest
  facts(): Fact[];
  addFact(text: string, at: number): Fact | 'full' | 'duplicate';
  removeFact(id: number): boolean;
  /** Messages and summaries, in one transaction. Facts and reminders stay. */
  clearConversation(): void;
  clearFacts(): void;
  counts(): { messages: number; facts: number };
  addReminder(kind: ReminderKind, text: string, dueAt: number, createdAt: number): Reminder;
  activeReminders(): Reminder[]; // doneAt null, by dueAt
  completeReminder(id: number, at: number): boolean; // also used for cancel
  close(): void;
}

export const MAX_FACTS = 30;
const SCHEMA_VERSION = 2;
const TOOL_RESULT_MAX = 300;

class NewerVersionError extends Error {}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  at INTEGER NOT NULL,
  tools TEXT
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
CREATE TABLE IF NOT EXISTS chat (
  one INTEGER PRIMARY KEY CHECK (one = 1),
  who TEXT NOT NULL,
  after_id INTEGER NOT NULL
);
`;

type Row = Record<string, unknown>;

function parseTools(raw: unknown): ToolRecord[] | undefined {
  if (typeof raw !== 'string') return undefined;
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v) || v.length === 0) return undefined;
    const out: ToolRecord[] = [];
    for (const t of v) {
      if (typeof t !== 'object' || t === null) return undefined;
      const { name, args, result } = t as Record<string, unknown>;
      if (typeof name !== 'string' || typeof result !== 'string') return undefined;
      out.push({ name, args: typeof args === 'object' && args !== null && !Array.isArray(args) ? (args as Record<string, unknown>) : {}, result });
    }
    return out;
  } catch {
    return undefined;
  }
}
function msg(r: Row): StoredMessage {
  const m: StoredMessage = { id: Number(r.id), role: r.role as 'user' | 'assistant', content: String(r.content), at: Number(r.at) };
  const tools = parseTools(r.tools);
  if (tools) m.tools = tools;
  return m;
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
    // Version 1 -> 2: messages.tools (old rows keep NULL).
    const cols = db.prepare('PRAGMA table_info(messages)').all() as Row[];
    if (!cols.some((c) => c.name === 'tools')) db.exec('ALTER TABLE messages ADD COLUMN tools TEXT');
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    return db;
  } catch (err) {
    try { db.close(); } catch { /* already unusable */ }
    throw err;
  }
}

function build(db: DatabaseSync, persistent: boolean): MemoryStore {
  const insMsg = db.prepare('INSERT INTO messages (role, content, at) VALUES (?, ?, ?)');
  const insMsgTools = db.prepare('INSERT INTO messages (role, content, at, tools) VALUES (?, ?, ?, ?)');
  const recent = db.prepare('SELECT * FROM (SELECT * FROM messages WHERE id > ? ORDER BY id DESC LIMIT ?) ORDER BY id ASC');
  const lastId = db.prepare('SELECT MAX(id) AS id FROM messages');
  const getChat = db.prepare('SELECT who, after_id FROM chat');
  const setChat = db.prepare('INSERT OR REPLACE INTO chat (one, who, after_id) VALUES (1, ?, ?)');
  const lastUpto = db.prepare('SELECT upto_id FROM summaries ORDER BY id DESC LIMIT 1');
  const afterId = db.prepare('SELECT * FROM messages WHERE id > ? ORDER BY id ASC');
  const insSum = db.prepare('INSERT INTO summaries (text, upto_id, at) VALUES (?, ?, ?)');
  const recentSum = db.prepare('SELECT * FROM (SELECT * FROM summaries ORDER BY id DESC LIMIT ?) ORDER BY id ASC');
  const allFacts = db.prepare('SELECT * FROM facts ORDER BY id ASC');
  const insFact = db.prepare('INSERT INTO facts (text, at) VALUES (?, ?)');
  const delFact = db.prepare('DELETE FROM facts WHERE id = ?');
  const countMsgs = db.prepare('SELECT COUNT(*) AS n FROM messages');
  const countFacts = db.prepare('SELECT COUNT(*) AS n FROM facts');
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
    addExchange(user, assistant, at, tools) {
      db.exec('BEGIN');
      try {
        insMsg.run('user', user, at);
        if (tools && tools.length > 0) {
          const cut = tools.map((t) => ({ name: t.name, args: t.args, result: t.result.slice(0, TOOL_RESULT_MAX) }));
          insMsgTools.run('assistant', assistant, at, JSON.stringify(cut));
        } else {
          insMsg.run('assistant', assistant, at);
        }
        db.exec('COMMIT');
      } catch (e) {
        try { db.exec('ROLLBACK'); } catch { /* nothing to roll back */ }
        throw e;
      }
    },
    recentMessages(limit, after = 0) {
      return (recent.all(after, limit) as Row[]).map(msg);
    },
    lastMessageId() {
      return Number((lastId.get() as Row).id ?? 0);
    },
    chat() {
      const r = getChat.get() as Row | undefined;
      return r ? { who: String(r.who), afterId: Number(r.after_id) } : null;
    },
    startChat(who, after) {
      setChat.run(who, after);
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
    clearConversation() {
      db.exec('BEGIN');
      try {
        db.exec('DELETE FROM messages');
        db.exec('DELETE FROM summaries');
        db.exec('COMMIT');
      } catch (e) {
        try { db.exec('ROLLBACK'); } catch { /* nothing to roll back */ }
        throw e;
      }
    },
    clearFacts() {
      db.exec('DELETE FROM facts');
    },
    counts() {
      return {
        messages: Number((countMsgs.get() as Row).n),
        facts: Number((countFacts.get() as Row).n),
      };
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
