import {
  NOTICE_HOTKEY_PROMPT,
  NOTICE_HOTKEY_UNSUPPORTED,
  noticeHotkeyBusy,
  noticeHotkeyFallback,
  noticeHotkeyKept,
  noticeHotkeySet,
  noticeHotkeySetUnsaved,
  noticeHotkeyTaken
} from '../../shared/notices';
import type { Notice } from '../../shared/types';

export const FALLBACK_HOTKEY = 'Control+Alt+N';
export const CAPTURE_TIMEOUT_MS = 15000;

export interface KeyInput {
  code: string;
  control: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
}
export type CapturedKey =
  | { kind: 'key'; accelerator: string }
  | { kind: 'modifier' }
  | { kind: 'cancel' }
  | { kind: 'unsupported' };

const PUNCTUATION: Record<string, string> = {
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/'
};
const NUMPAD: Record<string, string> = {
  NumpadAdd: 'numadd',
  NumpadSubtract: 'numsub',
  NumpadMultiply: 'nummult',
  NumpadDivide: 'numdiv',
  NumpadDecimal: 'numdec'
};
/** Keys that are safe to grab without a modifier. */
const BARE_OK = new Set(['Insert', 'Home', 'End', 'PageUp', 'PageDown', 'PrintScreen']);
/** Keys that are typed into other programs, so they need Ctrl or Alt. */
const NEEDS_MODIFIER: Record<string, string> = {
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  Backspace: 'Backspace',
  Delete: 'Delete',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right'
};

/** Returns the accelerator name of a physical key, and whether it needs Ctrl/Alt with it. */
function keyName(code: string): { name: string; needsModifier: boolean } | null {
  let m = /^Key([A-Z])$/.exec(code);
  if (m) return { name: m[1], needsModifier: true };
  m = /^Digit([0-9])$/.exec(code);
  if (m) return { name: m[1], needsModifier: true };
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return { name: code, needsModifier: false };
  // Only the backquote may be bare; the other punctuation keys are letters on the Russian layout.
  if (PUNCTUATION[code]) return { name: PUNCTUATION[code], needsModifier: code !== 'Backquote' };
  m = /^Numpad([0-9])$/.exec(code);
  if (m) return { name: `num${m[1]}`, needsModifier: false };
  if (NUMPAD[code]) return { name: NUMPAD[code], needsModifier: false };
  if (BARE_OK.has(code)) return { name: code, needsModifier: false };
  if (NEEDS_MODIFIER[code]) return { name: NEEDS_MODIFIER[code], needsModifier: true };
  return null;
}

export function inputToKey(input: KeyInput): CapturedKey {
  const { code } = input;
  if (code === 'Escape') return { kind: 'cancel' };
  if (/^(Control|Alt|Shift|Meta)(Left|Right)?$/.test(code)) return { kind: 'modifier' };
  if (input.meta) return { kind: 'unsupported' };
  const key = keyName(code);
  if (!key) return { kind: 'unsupported' };
  if (key.needsModifier && !input.control && !input.alt) return { kind: 'unsupported' };
  const parts: string[] = [];
  if (input.control) parts.push('Control');
  if (input.alt) parts.push('Alt');
  if (input.shift) parts.push('Shift');
  parts.push(key.name);
  return { kind: 'key', accelerator: parts.join('+') };
}

/**
 * New text of config/settings.json with voice.hotkey replaced, or null when the file
 * is not something we can safely rewrite (the caller must then leave it alone).
 */
export function withHotkey(raw: string | null, hotkey: string): string | null {
  let obj: Record<string, unknown>;
  if (raw === null) {
    obj = {};
  } else {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
    } catch {
      return null;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    obj = parsed as Record<string, unknown>;
  }
  const voice = obj['voice'];
  if (voice !== undefined && (typeof voice !== 'object' || voice === null || Array.isArray(voice))) return null;
  obj['voice'] = { ...(voice as Record<string, unknown> | undefined), hotkey };
  return JSON.stringify(obj, null, 2) + '\n';
}

export function chooseStartupHotkey(
  configured: string,
  register: (acc: string) => boolean
): { hotkey: string | null; notice: Notice | null } {
  if (register(configured)) return { hotkey: configured, notice: null };
  if (configured !== FALLBACK_HOTKEY && register(FALLBACK_HOTKEY)) {
    return { hotkey: FALLBACK_HOTKEY, notice: noticeHotkeyFallback(configured, FALLBACK_HOTKEY) };
  }
  return { hotkey: null, notice: noticeHotkeyTaken(configured) };
}

export interface HotkeyCaptureDeps {
  register(acc: string): boolean;
  unregister(acc: string): void;
  save(acc: string): void; // may throw
  notify(n: Notice): void;
  setTimer(ms: number, cb: () => void): () => void; // returns a canceller
  log?(line: string): void;
}

/** "Change hotkey…": waits for one key press, registers it, and always leaves a working key if it can. */
export class HotkeyCapture {
  private _active = false;
  private stopTimer: (() => void) | null = null;

  constructor(
    private readonly deps: HotkeyCaptureDeps,
    private _current: string | null
  ) {}

  get current(): string | null {
    return this._current;
  }
  get active(): boolean {
    return this._active;
  }

  start(): void {
    if (this._active) return;
    this._active = true;
    if (this._current) this.deps.unregister(this._current);
    this.deps.notify(NOTICE_HOTKEY_PROMPT);
    this.stopTimer = this.deps.setTimer(CAPTURE_TIMEOUT_MS, () => this.cancel());
  }

  /** Returns true when the key press was consumed. */
  key(input: KeyInput): boolean {
    if (!this._active) return false;
    const captured = inputToKey(input);
    if (captured.kind === 'modifier') return true;
    if (captured.kind === 'unsupported') {
      this.deps.notify(NOTICE_HOTKEY_UNSUPPORTED);
      return true;
    }
    if (captured.kind === 'cancel') {
      this.cancel();
      return true;
    }
    const acc = captured.accelerator;
    const old = this._current;
    this._active = false;
    if (acc === old) {
      // Same key: just put it back.
      if (this.deps.register(acc)) this.deps.notify(noticeHotkeySet(acc));
      else this.lost(acc);
    } else if (this.deps.register(acc)) {
      let saved = true;
      try {
        this.deps.save(acc);
      } catch (err) {
        saved = false;
        this.deps.log?.(`[voice] could not save hotkey: ${err instanceof Error ? err.message : String(err)}`);
      }
      this._current = acc;
      this.deps.notify(saved ? noticeHotkeySet(acc) : noticeHotkeySetUnsaved(acc));
    } else if (old === null) {
      this.deps.notify(noticeHotkeyBusy(acc, null));
    } else if (this.restore(old)) {
      this.deps.notify(noticeHotkeyBusy(acc, old));
    }
    this.endTimer();
    return true;
  }

  /** Esc, window blur or timeout. */
  cancel(): void {
    if (!this._active) return;
    const old = this._current;
    this._active = false;
    if (old === null) this.deps.notify(noticeHotkeyKept(null));
    else if (this.restore(old)) this.deps.notify(noticeHotkeyKept(old));
    this.endTimer();
  }

  private endTimer(): void {
    this.stopTimer?.();
    this.stopTimer = null;
  }

  /** Re-registers the old key. If it cannot be, current becomes null and the user is told. */
  private restore(old: string | null): boolean {
    if (old === null) return false;
    if (this.deps.register(old)) return true;
    this.lost(old);
    return false;
  }

  private lost(old: string): void {
    this._current = null;
    this.deps.notify(noticeHotkeyTaken(old));
  }
}
