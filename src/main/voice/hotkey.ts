import { globalShortcut } from 'electron';
import type { VoiceStatus } from './voice-service';

export type HotkeyAction = 'listen' | 'waking' | 'no-ears' | 'ignore';

export function hotkeyAction(status: VoiceStatus, sttReady: boolean): HotkeyAction {
  if (status === 'disabled') return 'ignore';
  if (status === 'starting') return 'waking';
  if (status === 'ready' && sttReady) return 'listen';
  return 'no-ears';
}

/** Registers the global push-to-talk key. Returns false if another app already owns it. */
export function registerVoiceHotkey(accelerator: string, onPress: () => void): boolean {
  try {
    return globalShortcut.register(accelerator, onPress);
  } catch {
    return false; // invalid accelerator string
  }
}
