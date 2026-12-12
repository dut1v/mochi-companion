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
  | { kind: 'quiet-end'; ms: number };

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
];

/** 'Code.exe' -> 'Code' (case-insensitive .exe tail). */
export function appLabel(app: string): string {
  return app.replace(/\.exe$/i, '');
}

/** Apps that never produce focus/start/exit events (lowercase exe names). */
export const APP_EVENT_EXEMPT: readonly string[] = [...SHELL_APPS, 'applicationframehost.exe'];
