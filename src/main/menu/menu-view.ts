import { isChattiness } from '../../shared/settings';
import type { Chattiness, MenuPlace, MenuView } from '../../shared/types';
import type { Words } from '../personality/words';
import type { QuietReason } from '../quiet/quiet-mode';

export interface MenuState {
  /** Her lines for the top of the menu. */
  words: Words['menu'];
  /** The name of what she wears, and its picture if this copy has one. */
  outfit: string;
  picture: Uint8Array | null;
  /** Her diary has a page the user has not opened yet. */
  newPage: boolean;
  chattiness: Chattiness;
  snoozedUntil: Date | null;
  quietReason: QuietReason;
  voiceEnabled: boolean;
  silent: boolean;
  muteLabel: 'Mute sounds' | 'Mute voice';
  muted: boolean;
}

/** Everything the menu can do. The switches say what is wanted, so an old picture of her state never turns one the wrong way. */
export interface MenuActions {
  setQuiet(on: boolean): void;
  snooze(on: boolean): void;
  setChattiness(c: Chattiness): void;
  setMuted(on: boolean): void;
  open(what: MenuPlace): void;
  quit(): void;
}

const pad = (n: number): string => String(n).padStart(2, '0');

function line(s: MenuState): string {
  if (s.quietReason !== 'off') return s.words.hidden;
  if (s.snoozedUntil) return s.words.silent;
  if (s.newPage) return s.words.newPage;
  return s.words.idle;
}

export function menuView(s: MenuState): MenuView {
  return {
    line: line(s),
    outfit: { name: s.outfit, picture: s.picture },
    newPage: s.newPage,
    chattiness: s.chattiness,
    silentUntil: s.snoozedUntil && `${pad(s.snoozedUntil.getHours())}:${pad(s.snoozedUntil.getMinutes())}`,
    hidden: s.quietReason === 'off' ? 'no' : s.quietReason === 'manual' ? 'yes' : 'locked',
    mute: s.voiceEnabled && !s.silent ? { label: s.muteLabel, on: s.muted } : null
  };
}

const PLACES: readonly unknown[] = ['outfits', 'diary', 'settings'] satisfies MenuPlace[];

/** Runs a command from the menu's page; nothing from the page is trusted. 'close': the menu has done its work. */
export function runCommand(command: unknown, a: MenuActions): 'stay' | 'close' {
  const c = (typeof command === 'object' && command !== null ? command : {}) as Record<string, unknown>;
  if (c.do === 'quit') {
    a.quit();
    return 'close';
  }
  if (c.do === 'open' && PLACES.includes(c.what)) {
    a.open(c.what as MenuPlace);
    return 'close';
  }
  if (c.do === 'talk' && isChattiness(c.how)) a.setChattiness(c.how);
  else if (c.do === 'silent' && typeof c.on === 'boolean') a.snooze(c.on);
  else if (c.do === 'hide' && typeof c.on === 'boolean') a.setQuiet(c.on);
  else if (c.do === 'mute' && typeof c.on === 'boolean') a.setMuted(c.on);
  else throw new Error('no such command');
  return 'stay';
}
