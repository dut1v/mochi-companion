import { SHELL_APPS } from './fullscreen';

export type PcEvent =
  | { kind: 'app-focus'; app: string; title: string }
  | { kind: 'app-start'; app: string }
  | { kind: 'app-exit'; app: string }
  | { kind: 'back'; awayMs: number }
  | { kind: 'first-today' }
  | { kind: 'late-night' }
  | { kind: 'long-session'; hours: number }
  | { kind: 'high-load'; what: 'cpu' | 'ram' }
  | { kind: 'download-done'; file: string }
  | { kind: 'quiet-end'; ms: number }
  | { kind: 'pet' }
  | { kind: 'poke'; where: 'head' | 'body'; count: number }
  | { kind: 'diary-open' };

export type EventKind = PcEvent['kind'];

export const EVENT_KINDS: readonly EventKind[] = [
  'app-focus',
  'app-start',
  'app-exit',
  'back',
  'first-today',
  'late-night',
  'long-session',
  'high-load',
  'download-done',
  'quiet-end',
  'pet',
  'poke',
  'diary-open',
];

/** 'Code.exe' -> 'Code' (case-insensitive .exe tail). */
export function appLabel(app: string): string {
  return app.replace(/\.exe$/i, '');
}

/** Longest window title that reaches the model. */
export const TITLE_MAX = 60;

/** A window title as one clean line for the model: whitespace collapsed, control characters removed, cut at TITLE_MAX with an ellipsis. */
export function cleanTitle(t: string): string {
  const s = t
    .replace(/\s+/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .trim();
  return s.length > TITLE_MAX ? `${s.slice(0, TITLE_MAX)}…` : s;
}

/** Apps that never produce focus/start/exit events (lowercase exe names). */
export const APP_EVENT_EXEMPT: readonly string[] = [...SHELL_APPS, 'applicationframehost.exe'];
