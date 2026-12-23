import { describe, expect, it, vi } from 'vitest';
import { WORDS } from '../personality';
import { menuView, runCommand, type MenuActions, type MenuState } from './menu-view';

const state = (over: Partial<MenuState> = {}): MenuState => ({
  words: WORDS.tsundere.menu, outfit: 'Lavender dress', picture: null, newPage: false, chattiness: 'normal', snoozedUntil: null,
  quietReason: 'off', voiceEnabled: true, silent: false, muteLabel: 'Mute voice', muted: false, ...over
});

describe('menuView', () => {
  it('shows what she wears, how much she talks and whether there is a new page', () => {
    const picture = new Uint8Array([1]);
    expect(menuView(state({ picture, newPage: true, chattiness: 'chatty' }))).toMatchObject({
      outfit: { name: 'Lavender dress', picture }, newPage: true, chattiness: 'chatty', silentUntil: null, hidden: 'no'
    });
  });

  it('says until when she is silent', () => {
    expect(menuView(state({ snoozedUntil: new Date(2026, 11, 24, 22, 40) })).silentUntil).toBe('22:40');
    expect(menuView(state({ snoozedUntil: new Date(2026, 11, 25, 0, 5) })).silentUntil).toBe('00:05');
  });

  it('tells hidden by the user from hidden by a full screen', () => {
    expect(menuView(state({ quietReason: 'manual' })).hidden).toBe('yes');
    expect(menuView(state({ quietReason: 'auto' })).hidden).toBe('locked');
  });

  it('has a mute switch only when she makes sounds', () => {
    expect(menuView(state({ muted: true })).mute).toEqual({ label: 'Mute voice', on: true });
    expect(menuView(state({ silent: true })).mute).toBeNull();
    expect(menuView(state({ voiceEnabled: false })).mute).toBeNull();
  });

  it('her line fits what is going on', () => {
    const line = (over: Partial<MenuState>): string => menuView(state(over)).line;
    expect(line({})).toBe('What is it now, baka?');
    expect(line({ newPage: true })).toBe('Do not read it. I mean it.');
    expect(line({ snoozedUntil: new Date(), newPage: true })).toBe('I am not talking to you.');
    expect(line({ quietReason: 'manual', snoozedUntil: new Date() })).toBe('I am not here, baka.');
    expect(line({ quietReason: 'auto' })).toBe('I am not here, baka.');
    expect(line({ words: WORDS.kuudere.menu })).toBe('Yes?');
  });
});

describe('runCommand', () => {
  const actions = () => ({ setQuiet: vi.fn(), snooze: vi.fn(), setChattiness: vi.fn(), setMuted: vi.fn(), open: vi.fn(), quit: vi.fn() }) satisfies MenuActions;

  it('sets what the user saw being switched, never the opposite of what is now', () => {
    const a = actions();
    expect(runCommand({ do: 'silent', on: false }, a)).toBe('stay');
    expect(runCommand({ do: 'hide', on: true }, a)).toBe('stay');
    expect(runCommand({ do: 'mute', on: true }, a)).toBe('stay');
    expect(runCommand({ do: 'talk', how: 'quiet' }, a)).toBe('stay');
    expect(a.snooze.mock.calls).toEqual([[false]]);
    expect(a.setQuiet.mock.calls).toEqual([[true]]);
    expect(a.setMuted.mock.calls).toEqual([[true]]);
    expect(a.setChattiness.mock.calls).toEqual([['quiet']]);
  });

  it('opening a window and quitting close the menu', () => {
    const a = actions();
    for (const what of ['outfits', 'diary', 'settings'] as const) expect(runCommand({ do: 'open', what }, a)).toBe('close');
    expect(a.open.mock.calls).toEqual([['outfits'], ['diary'], ['settings']]);
    expect(runCommand({ do: 'quit' }, a)).toBe('close');
    expect(a.quit).toHaveBeenCalledOnce();
  });

  it('refuses anything else', () => {
    const a = actions();
    for (const bad of [null, 'quit', {}, { do: 'rm' }, { do: 'hide' }, { do: 'hide', on: 1 }, { do: 'talk', how: 'loud' }, { do: 'open', what: 'shell' }, { do: 'open', what: 'constructor' }]) {
      expect(() => runCommand(bad, a)).toThrow('no such command');
    }
    for (const f of Object.values(a)) expect(f).not.toHaveBeenCalled();
  });
});
