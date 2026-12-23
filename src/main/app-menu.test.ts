import { describe, expect, it, vi } from 'vitest';
import { buildMenu, type MenuActions, type MenuState } from './app-menu';

const s: MenuState = {
  quietActive: false,
  quietReason: 'off',
  snoozed: false,
  chattiness: 'normal',
  voiceEnabled: true,
  silent: true,
  muteLabel: 'Mute voice',
  muted: false,
  peeking: false
};
function actions(): MenuActions {
  return {
    setQuiet: vi.fn(),
    snooze: vi.fn(),
    setChattiness: vi.fn(),
    toggleMute: vi.fn(),
    changeHotkey: vi.fn(),
    openSetup: vi.fn(),
    openSettings: vi.fn(),
    openOutfits: vi.fn(),
    openDiary: vi.fn(),
    quit: vi.fn()
  };
}
const names = (items: Electron.MenuItemConstructorOptions[]) => items.map((i) => i.label ?? i.type);

describe('buildMenu', () => {
  it('lists the items in order', () => {
    expect(names(buildMenu(s, actions()))).toEqual([
      'Quiet mode',
      'Be quiet for an hour',
      'Chattiness',
      'Outfits…',
      'Her diary…',
      'separator',
      'Change hotkey…',
      'Setup…',
      'Settings…',
      'separator',
      'Quit'
    ]);
  });

  it('has Settings… right before the Quit separator, in both states', () => {
    for (const voiceEnabled of [true, false]) {
      const a = actions();
      const items = buildMenu({ ...s, voiceEnabled, silent: false }, a);
      const quit = items.findIndex((i) => i.label === 'Quit');
      expect(quit).toBe(items.length - 1);
      expect(items[quit - 1]).toMatchObject({ type: 'separator' });
      expect(items[quit - 2]).toMatchObject({ label: 'Settings…' });
      expect(items.filter((i) => i.label === 'Settings…')).toHaveLength(1);
      (items[quit - 2].click as () => void)();
      expect(a.openSettings).toHaveBeenCalledTimes(1);
    }
  });

  it('shows Mute only when there is sound', () => {
    const items = buildMenu({ ...s, silent: false }, actions());
    expect(names(items)).toEqual([
      'Quiet mode',
      'Be quiet for an hour',
      'Chattiness',
      'Outfits…',
      'Her diary…',
      'separator',
      'Mute voice',
      'Change hotkey…',
      'Setup…',
      'Settings…',
      'separator',
      'Quit'
    ]);
    expect(items[6]).toMatchObject({ type: 'checkbox', checked: false });
  });

  it('hides voice items when voice is off', () => {
    expect(names(buildMenu({ ...s, voiceEnabled: false, silent: false }, actions()))).toEqual([
      'Quiet mode',
      'Be quiet for an hour',
      'Chattiness',
      'Outfits…',
      'Her diary…',
      'separator',
      'Setup…',
      'Settings…',
      'separator',
      'Quit'
    ]);
  });

  it('has Setup… right before Settings…, and its click opens the setup window', () => {
    for (const voiceEnabled of [true, false]) {
      const a = actions();
      const items = buildMenu({ ...s, voiceEnabled }, a);
      const settings = items.findIndex((i) => i.label === 'Settings…');
      expect(items[settings - 1]).toMatchObject({ label: 'Setup…' });
      expect(items.filter((i) => i.label === 'Setup…')).toHaveLength(1);
      (items[settings - 1].click as () => void)();
      expect(a.openSetup).toHaveBeenCalledTimes(1);
      expect(a.openSettings).not.toHaveBeenCalled();
    }
  });

  it('Outfits… opens her wardrobe', () => {
    const a = actions();
    const item = buildMenu(s, a).find((i) => i.label === 'Outfits…')!;
    expect(item.enabled).not.toBe(false);
    (item.click as () => void)();
    expect(a.openOutfits).toHaveBeenCalledTimes(1);
  });

  it('Her diary… opens it', () => {
    const a = actions();
    const item = buildMenu(s, a).find((i) => i.label === 'Her diary…')!;
    expect(item.enabled).not.toBe(false);
    (item.click as () => void)();
    expect(a.openDiary).toHaveBeenCalledTimes(1);
  });

  it('mute click toggles', () => {
    const a = actions();
    (buildMenu({ ...s, silent: false }, a)[6].click as () => void)();
    expect(a.toggleMute).toHaveBeenCalled();
  });

  it('Change hotkey is disabled while she is hidden by quiet mode, and back during a peek', () => {
    const hk = (st: MenuState) => buildMenu(st, actions()).find((i) => i.label === 'Change hotkey…');
    expect(hk(s)).toMatchObject({ enabled: true });
    expect(hk({ ...s, quietActive: true, quietReason: 'manual' })).toMatchObject({ enabled: false });
    expect(hk({ ...s, quietActive: true, quietReason: 'manual', peeking: true })).toMatchObject({ enabled: true });
  });

  it('fullscreen quiet mode cannot be switched off from the menu', () => {
    const q = buildMenu({ ...s, quietActive: true, quietReason: 'auto' }, actions())[0];
    expect(q).toMatchObject({ label: 'Quiet mode (fullscreen)', checked: true, enabled: false });
  });

  it('quiet mode click turns manual on, and off only when manual', () => {
    const a = actions();
    (buildMenu(s, a)[0].click as () => void)();
    expect(a.setQuiet).toHaveBeenLastCalledWith(true);
    (buildMenu({ ...s, quietActive: true, quietReason: 'manual' }, a)[0].click as () => void)();
    expect(a.setQuiet).toHaveBeenLastCalledWith(false);
  });

  it('chattiness is a radio submenu that calls back', () => {
    const a = actions();
    const sub = buildMenu(s, a)[2].submenu as Electron.MenuItemConstructorOptions[];
    expect(sub.map((i) => i.label)).toEqual(['Quiet', 'Normal', 'Chatty']);
    expect(sub.map((i) => i.checked)).toEqual([false, true, false]);
    expect(sub.every((i) => i.type === 'radio')).toBe(true);
    (sub[0].click as () => void)();
    expect(a.setChattiness).toHaveBeenCalledWith('quiet');
  });

  it('snooze toggles', () => {
    const a = actions();
    (buildMenu(s, a)[1].click as () => void)();
    expect(a.snooze).toHaveBeenLastCalledWith(true);
    const item = buildMenu({ ...s, snoozed: true }, a)[1];
    expect(item.checked).toBe(true);
    (item.click as () => void)();
    expect(a.snooze).toHaveBeenLastCalledWith(false);
  });
});
