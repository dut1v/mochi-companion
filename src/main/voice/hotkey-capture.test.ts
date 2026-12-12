import { describe, expect, it } from 'vitest';
import {
  CAPTURE_TIMEOUT_MS,
  FALLBACK_HOTKEY,
  HotkeyCapture,
  chooseStartupHotkey,
  inputToKey,
  withHotkey,
  type KeyInput
} from './hotkey-capture';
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

function k(code: string, mods: Partial<Omit<KeyInput, 'code'>> = {}): KeyInput {
  return { code, control: false, alt: false, shift: false, meta: false, ...mods };
}

describe('inputToKey', () => {
  it('maps keys', () => {
    expect(inputToKey(k('Backquote'))).toEqual({ kind: 'key', accelerator: '`' });
    expect(inputToKey(k('KeyN', { control: true, alt: true }))).toEqual({ kind: 'key', accelerator: 'Control+Alt+N' });
    expect(inputToKey(k('F8', { shift: true }))).toEqual({ kind: 'key', accelerator: 'Shift+F8' });
    expect(inputToKey(k('Numpad5'))).toEqual({ kind: 'key', accelerator: 'num5' });
    expect(inputToKey(k('KeyQ', { alt: true }))).toEqual({ kind: 'key', accelerator: 'Alt+Q' });
    expect(inputToKey(k('Digit3', { control: true, shift: true }))).toEqual({ kind: 'key', accelerator: 'Control+Shift+3' });
    expect(inputToKey(k('ArrowUp', { alt: true }))).toEqual({ kind: 'key', accelerator: 'Alt+Up' });
    expect(inputToKey(k('F24'))).toEqual({ kind: 'key', accelerator: 'F24' });
    expect(inputToKey(k('NumpadAdd'))).toEqual({ kind: 'key', accelerator: 'numadd' });
    expect(inputToKey(k('PageUp'))).toEqual({ kind: 'key', accelerator: 'PageUp' });
    expect(inputToKey(k('Slash', { alt: true }))).toEqual({ kind: 'key', accelerator: 'Alt+/' });
    expect(inputToKey(k('BracketLeft', { control: true }))).toEqual({ kind: 'key', accelerator: 'Control+[' });
  });
  it('bare punctuation other than Backquote is unsupported (letters on the Russian layout)', () => {
    for (const code of ['Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Comma', 'Period', 'Slash'])
      expect(inputToKey(k(code)).kind).toBe('unsupported');
    expect(inputToKey(k('BracketLeft', { shift: true })).kind).toBe('unsupported');
    expect(inputToKey(k('Backquote'))).toEqual({ kind: 'key', accelerator: '`' });
  });
  it('rejects bare letters, the Windows key and unknown codes', () => {
    for (const bad of [
      k('KeyQ'),
      k('KeyQ', { shift: true }),
      k('Space'),
      k('KeyN', { meta: true, control: true }),
      k('IntlBackslash'),
      k('F8', { meta: true }),
      k('Backquote', { meta: true })
    ])
      expect(inputToKey(bad).kind).toBe('unsupported');
  });
  it('modifiers wait, Escape cancels', () => {
    expect(inputToKey(k('ControlLeft', { control: true })).kind).toBe('modifier');
    expect(inputToKey(k('ShiftRight', { shift: true })).kind).toBe('modifier');
    expect(inputToKey(k('MetaLeft', { meta: true })).kind).toBe('modifier');
    expect(inputToKey(k('Escape')).kind).toBe('cancel');
    expect(inputToKey(k('Escape', { control: true })).kind).toBe('cancel');
  });
});

describe('withHotkey', () => {
  it('keeps every other field, strips BOM, 2-space JSON + newline', () => {
    const out = withHotkey(
      '\uFEFF' + JSON.stringify({ ollama: { model: 'ornith-1.5:9b' }, voice: { mode: 'sounds', hotkey: 'Control+Alt+N' } }),
      '`'
    )!;
    expect(out.startsWith('\uFEFF')).toBe(false);
    expect(out.endsWith('}\n')).toBe(true);
    expect(out).toContain('\n  "ollama"');
    expect(JSON.parse(out)).toEqual({ ollama: { model: 'ornith-1.5:9b' }, voice: { mode: 'sounds', hotkey: '`' } });
  });
  it('no file gives a minimal one; broken or odd file gives null', () => {
    expect(JSON.parse(withHotkey(null, '`')!)).toEqual({ voice: { hotkey: '`' } });
    for (const raw of ['{oops', '[]', 'null', '"x"', '{"voice":5}', '{"voice":[]}', '{"voice":null}']) expect(withHotkey(raw, '`')).toBeNull();
    expect(JSON.parse(withHotkey('{"userName":""}', 'F8')!)).toEqual({ userName: '', voice: { hotkey: 'F8' } });
  });
});

describe('chooseStartupHotkey', () => {
  it('configured, then fallback, then nothing', () => {
    expect(chooseStartupHotkey('`', () => true)).toEqual({ hotkey: '`', notice: null });
    expect(chooseStartupHotkey('`', (a) => a === FALLBACK_HOTKEY)).toEqual({
      hotkey: FALLBACK_HOTKEY,
      notice: noticeHotkeyFallback('`', FALLBACK_HOTKEY)
    });
    const tried: string[] = [];
    expect(chooseStartupHotkey('`', (a) => (tried.push(a), false))).toEqual({ hotkey: null, notice: noticeHotkeyTaken('`') });
    expect(tried).toEqual(['`', FALLBACK_HOTKEY]);
    expect(chooseStartupHotkey(FALLBACK_HOTKEY, () => false).notice).toEqual(noticeHotkeyTaken(FALLBACK_HOTKEY));
  });
});

describe('HotkeyCapture', () => {
  function setup(current: string | null = '`', opts: { taken?: string[]; saveThrows?: boolean } = {}) {
    const calls: unknown[] = [];
    const logs: string[] = [];
    let timerCb: (() => void) | null = null;
    const taken = new Set(opts.taken ?? []);
    const capture = new HotkeyCapture(
      {
        register: (a) => {
          calls.push(`register ${a}`);
          return !taken.has(a);
        },
        unregister: (a) => calls.push(`unregister ${a}`),
        save: (a) => {
          calls.push(`save ${a}`);
          if (opts.saveThrows) throw new Error('disk full');
        },
        notify: (n: Notice) => calls.push(n),
        setTimer: (ms, cb) => {
          calls.push(`timer ${ms}`);
          timerCb = cb;
          return () => {
            calls.push('timer cancelled');
            timerCb = null;
          };
        },
        log: (l) => logs.push(l)
      },
      current
    );
    return { capture, calls, logs, fire: () => timerCb?.() };
  }
  const clear = (calls: unknown[]) => calls.splice(0);

  it('start unregisters, prompts and arms the timeout', () => {
    const { capture, calls } = setup();
    capture.start();
    expect(calls).toEqual(['unregister `', NOTICE_HOTKEY_PROMPT, `timer ${CAPTURE_TIMEOUT_MS}`]);
    expect(capture.active).toBe(true);
  });
  it('a free key is registered and saved', () => {
    const { capture, calls } = setup();
    capture.start();
    clear(calls);
    expect(capture.key(k('F8'))).toBe(true);
    expect(calls).toEqual(['register F8', 'save F8', noticeHotkeySet('F8'), 'timer cancelled']);
    expect(capture.current).toBe('F8');
    expect(capture.active).toBe(false);
  });
  it('a taken key restores the old one', () => {
    const { capture, calls } = setup('`', { taken: ['F8'] });
    capture.start();
    clear(calls);
    capture.key(k('F8'));
    expect(calls).toEqual(['register F8', 'register `', noticeHotkeyBusy('F8', '`'), 'timer cancelled']);
    expect(capture.current).toBe('`');
    expect(capture.active).toBe(false);
  });
  it('the same key is re-registered without saving', () => {
    const { capture, calls } = setup();
    capture.start();
    clear(calls);
    capture.key(k('Backquote'));
    expect(calls).toEqual(['register `', noticeHotkeySet('`'), 'timer cancelled']);
  });
  it('Esc, timeout and blur keep the old key', () => {
    for (const end of [
      (s: ReturnType<typeof setup>) => s.capture.key(k('Escape')),
      (s: ReturnType<typeof setup>) => s.fire(),
      (s: ReturnType<typeof setup>) => s.capture.cancel()
    ]) {
      const s = setup();
      s.capture.start();
      clear(s.calls);
      end(s);
      expect(s.calls).toEqual(['register `', noticeHotkeyKept('`'), 'timer cancelled']);
      expect(s.capture.active).toBe(false);
      expect(s.capture.current).toBe('`');
    }
  });
  it('a lone modifier keeps waiting; unsupported warns and keeps waiting', () => {
    const { capture, calls } = setup();
    capture.start();
    clear(calls);
    expect(capture.key(k('ControlLeft', { control: true }))).toBe(true);
    expect(calls).toEqual([]);
    expect(capture.key(k('KeyQ'))).toBe(true);
    expect(calls).toEqual([NOTICE_HOTKEY_UNSUPPORTED]);
    expect(capture.active).toBe(true);
  });
  it('does nothing while inactive; start twice is a no-op', () => {
    const { capture, calls } = setup();
    expect(capture.key(k('F8'))).toBe(false);
    capture.cancel();
    expect(calls).toEqual([]);
    capture.start();
    clear(calls);
    capture.start();
    expect(calls).toEqual([]);
  });
  it('a failing save is logged but the change stands', () => {
    const { capture, logs, calls } = setup('`', { saveThrows: true });
    capture.start();
    clear(calls);
    capture.key(k('F8'));
    expect(calls).toContain('save F8');
    expect(calls).toContainEqual(noticeHotkeySetUnsaved('F8'));
    expect(calls).not.toContainEqual(noticeHotkeySet('F8'));
    expect(capture.current).toBe('F8');
    expect(logs.join(' ')).toContain('disk full');
  });
  it('with no current key, start does not unregister and Esc registers nothing', () => {
    const { capture, calls } = setup(null);
    capture.start();
    expect(calls).toEqual([NOTICE_HOTKEY_PROMPT, `timer ${CAPTURE_TIMEOUT_MS}`]);
    clear(calls);
    capture.key(k('Escape'));
    expect(calls).toEqual([noticeHotkeyKept(null), 'timer cancelled']);
    expect(capture.current).toBeNull();
  });
  it('a busy key with no current key says so', () => {
    const { capture, calls } = setup(null, { taken: ['F8'] });
    capture.start();
    clear(calls);
    capture.key(k('F8'));
    expect(calls).toEqual(['register F8', noticeHotkeyBusy('F8', null), 'timer cancelled']);
  });
  it('if the old key cannot be re-registered, current becomes null and the user is told', () => {
    const { capture, calls } = setup('`', { taken: ['`'] });
    capture.start();
    clear(calls);
    capture.cancel();
    expect(calls).toEqual(['register `', noticeHotkeyTaken('`'), 'timer cancelled']);
    expect(capture.current).toBeNull();
  });
});

describe('hotkey prompt notice', () => {
  it('the prompt stays as long as the capture waits', () => expect(NOTICE_HOTKEY_PROMPT.holdMs).toBe(CAPTURE_TIMEOUT_MS));
  it('the unsupported-key reply stays as long too', () => expect(NOTICE_HOTKEY_UNSUPPORTED.holdMs).toBe(CAPTURE_TIMEOUT_MS));
});
