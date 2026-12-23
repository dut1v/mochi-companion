import type { Chattiness } from '../shared/types';
import type { QuietReason } from './quiet/quiet-mode';

export interface MenuState {
  quietActive: boolean;
  quietReason: QuietReason;
  snoozed: boolean;
  chattiness: Chattiness;
  voiceEnabled: boolean;
  silent: boolean;
  muteLabel: 'Mute sounds' | 'Mute voice';
  muted: boolean;
  /** Quiet mode is active but she is shown for a moment. */
  peeking: boolean;
}

export interface MenuActions {
  setQuiet(on: boolean): void;
  snooze(on: boolean): void;
  setChattiness(c: Chattiness): void;
  toggleMute(): void;
  changeHotkey(): void;
  /** The first-setup window: downloads what is missing. */
  openSetup(): void;
  openSettings(): void;
  /** The window where she changes her clothes. */
  openOutfits(): void;
  /** Her secret diary. */
  openDiary(): void;
  quit(): void;
}

const LEVELS: { id: Chattiness; label: string }[] = [
  { id: 'quiet', label: 'Quiet' },
  { id: 'normal', label: 'Normal' },
  { id: 'chatty', label: 'Chatty' }
];

/** One menu for both the overlay's right-click menu and the tray. */
export function buildMenu(s: MenuState, a: MenuActions): Electron.MenuItemConstructorOptions[] {
  const auto = s.quietReason === 'auto';
  const items: Electron.MenuItemConstructorOptions[] = [
    {
      label: auto ? 'Quiet mode (fullscreen)' : 'Quiet mode',
      type: 'checkbox',
      checked: s.quietActive,
      enabled: !auto,
      click: () => a.setQuiet(!(s.quietReason === 'manual'))
    },
    { label: 'Be quiet for an hour', type: 'checkbox', checked: s.snoozed, click: () => a.snooze(!s.snoozed) },
    {
      label: 'Chattiness',
      submenu: LEVELS.map((l) => ({
        label: l.label,
        type: 'radio' as const,
        checked: s.chattiness === l.id,
        click: () => a.setChattiness(l.id)
      }))
    },
    { label: 'Outfits…', click: () => a.openOutfits() },
    { label: 'Her diary…', click: () => a.openDiary() },
    { type: 'separator' }
  ];
  if (s.voiceEnabled && !s.silent) items.push({ label: s.muteLabel, type: 'checkbox', checked: s.muted, click: () => a.toggleMute() });
  if (s.voiceEnabled) items.push({ label: 'Change hotkey…', enabled: !s.quietActive || s.peeking, click: () => a.changeHotkey() });
  items.push({ label: 'Setup…', click: () => a.openSetup() });
  items.push({ label: 'Settings…', click: () => a.openSettings() });
  items.push({ type: 'separator' });
  items.push({ label: 'Quit', click: () => a.quit() });
  return items;
}
