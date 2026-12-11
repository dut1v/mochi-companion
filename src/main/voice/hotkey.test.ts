import { describe, expect, it } from 'vitest';
import { hotkeyAction } from './hotkey';

describe('hotkeyAction', () => {
  it('ignores the key when voice is disabled', () => expect(hotkeyAction('disabled', false)).toBe('ignore'));
  it('says the ears are waking while the helper starts', () => expect(hotkeyAction('starting', false)).toBe('waking'));
  it('listens when ready and stt is ready', () => expect(hotkeyAction('ready', true)).toBe('listen'));
  it('has no ears when ready but stt is not', () => expect(hotkeyAction('ready', false)).toBe('no-ears'));
  it('has no ears when the helper failed', () => expect(hotkeyAction('failed', false)).toBe('no-ears'));
});
