import { said } from '../../shared/personalities';
import type { CannedLine } from '../../shared/types';
import { appLabel, type EventKind, type PcEvent } from './types';

const FILE_MAX = 40;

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
    /** "[mood] words" per event, asked for every time: they change with who she is. */
    private readonly lines: () => Partial<Record<EventKind, readonly string[]>>,
    private readonly random: () => number = Math.random,
  ) {}

  pick(e: PcEvent): CannedLine | null {
    const src = this.lines()[e.kind];
    if (!src || src.length === 0) return null;
    const start = Math.min(src.length - 1, Math.floor(this.random() * src.length));
    const prev = this.last.get(e.kind);
    let fallback: CannedLine | null = null;
    for (let i = 0; i < src.length; i++) {
      const filled = fillLine(said(src[(start + i) % src.length]), e);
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
