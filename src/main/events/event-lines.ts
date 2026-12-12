import { readFileSync } from 'node:fs';
import { EMOTIONS, type CannedLine, type Emotion } from '../../shared/types';
import { appLabel, EVENT_KINDS, type EventKind, type PcEvent } from './types';

export type EventLines = Partial<Record<EventKind, CannedLine[]>>;

const TAG = /^\[([a-z]+)\]\s*(.*)$/s;
const FILE_MAX = 40;

function parseLine(raw: string): CannedLine | null {
  const m = TAG.exec(raw);
  if (m && (EMOTIONS as readonly string[]).includes(m[1])) {
    const text = m[2].trim();
    return text ? { emotion: m[1] as Emotion, text } : null;
  }
  const text = raw.trim();
  return text ? { emotion: 'neutral', text } : null;
}

export function parseEventLines(json: string, log: (line: string) => void): EventLines {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch (err) {
    log(`[events] event-lines.json is not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
    return {};
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    log('[events] event-lines.json must be an object');
    return {};
  }
  const out: EventLines = {};
  for (const [key, value] of Object.entries(data)) {
    if (!(EVENT_KINDS as readonly string[]).includes(key)) {
      log(`[events] event-lines.json: unknown kind "${key}"`);
      continue;
    }
    if (!Array.isArray(value)) continue;
    const lines: CannedLine[] = [];
    for (const item of value) {
      if (typeof item !== 'string') continue;
      const line = parseLine(item);
      if (line) lines.push(line);
    }
    if (lines.length > 0) out[key as EventKind] = lines;
  }
  return out;
}

export function loadEventLines(path: string, log: (line: string) => void): EventLines {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (err) {
    log(`[events] cannot read event-lines.json: ${err instanceof Error ? err.message : String(err)}`);
    return {};
  }
  return parseEventLines(text, log);
}

function placeholders(e: PcEvent): Record<string, string | undefined> {
  switch (e.kind) {
    case 'app-focus':
    case 'app-start':
    case 'app-exit':
      return { app: appLabel(e.app) };
    case 'back':
      return { minutes: String(Math.round(e.awayMs / 60000)) };
    case 'quiet-end':
      return { minutes: String(Math.round(e.ms / 60000)) };
    case 'long-session':
      return { hours: String(e.hours) };
    case 'download-done':
      return { file: e.file.length > FILE_MAX ? e.file.slice(0, FILE_MAX) + '…' : e.file };
    default:
      return {};
  }
}

/** Substitutes {app} {minutes} {hours} {file}; null if the line needs a value the event lacks. */
export function fillLine(line: CannedLine, e: PcEvent): CannedLine | null {
  const values = placeholders(e);
  let missing = false;
  const text = line.text.replace(/\{(app|minutes|hours|file)\}/g, (_m, name: string) => {
    const v = values[name];
    if (v === undefined) {
      missing = true;
      return '';
    }
    return v;
  });
  return missing ? null : { emotion: line.emotion, text };
}

export class LinePicker {
  private readonly last = new Map<EventKind, string>();

  constructor(
    private readonly lines: EventLines,
    private readonly random: () => number = Math.random,
  ) {}

  pick(e: PcEvent): CannedLine | null {
    const src = this.lines[e.kind];
    if (!src || src.length === 0) return null;
    const start = Math.min(src.length - 1, Math.floor(this.random() * src.length));
    const prev = this.last.get(e.kind);
    let fallback: CannedLine | null = null;
    for (let i = 0; i < src.length; i++) {
      const filled = fillLine(src[(start + i) % src.length], e);
      if (!filled) continue;
      if (filled.text !== prev) {
        this.last.set(e.kind, filled.text);
        return filled;
      }
      fallback ??= filled;
    }
    // Only the previous text is usable: repeating beats staying silent.
    return fallback;
  }
}
