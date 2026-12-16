import type { ToolDef } from './registry';

export const VK = { playPause: 0xb3, next: 0xb0, previous: 0xb1, volumeMute: 0xad, volumeDown: 0xae, volumeUp: 0xaf } as const;

export interface KeyPresser {
  /** keybd_event down+up, no window is activated. */
  press(vk: number, times?: number): void;
}

const KEYEVENTF_EXTENDEDKEY = 0x1;
const KEYEVENTF_KEYUP = 0x2;

/** Returns null when koffi or user32 cannot be loaded. */
export function createKeyPresser(log: (l: string) => void): KeyPresser | null {
  try {
    // Lazy require: a koffi that fails to load must not break app startup.
    const koffi: typeof import('koffi') = require('koffi');
    const user32 = koffi.load('user32.dll');
    const keybd_event = user32.func('__stdcall', 'keybd_event', 'void', ['uint8_t', 'uint8_t', 'uint32_t', 'uintptr_t']);
    return {
      press(vk, times = 1) {
        for (let i = 0; i < times; i++) {
          keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY, 0);
          keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, 0);
        }
      },
    };
  } catch (e) {
    log(`[media] keys unavailable: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/** Windows moves the volume in 2% steps: 50 presses down reach 0, then half the level up. */
export function volumePlan(input: { level?: number; change?: 'up' | 'down' | 'mute' }): { vk: number; times: number }[] {
  if (input.level !== undefined) {
    const plan = [{ vk: VK.volumeDown as number, times: 50 }];
    const up = Math.round(input.level / 2);
    if (up > 0) plan.push({ vk: VK.volumeUp, times: up });
    return plan;
  }
  if (input.change === 'mute') return [{ vk: VK.volumeMute, times: 1 }];
  if (input.change === 'up') return [{ vk: VK.volumeUp, times: 5 }];
  if (input.change === 'down') return [{ vk: VK.volumeDown, times: 5 }];
  return [];
}

const NO_KEYS = { ok: false, text: "I can't reach the media keys right now.", followUp: true } as const;

export function mediaControlTool(keys: KeyPresser | null): ToolDef {
  const vks = { play_pause: VK.playPause, next: VK.next, previous: VK.previous } as const;
  return {
    name: 'media_control',
    description: 'Control the music or video that is playing: play/pause, next or previous track. (Russian: пауза, следующий трек)',
    params: {
      properties: { action: { type: 'string', enum: ['play_pause', 'next', 'previous'], description: 'What to do with the player' } },
      required: ['action'],
    },
    async run(args) {
      if (!keys) return { ...NO_KEYS };
      const action = String(args.action) as keyof typeof vks;
      try {
        keys.press(vks[action], 1);
      } catch (e) {
        return { ok: false, text: `Media key failed: ${e instanceof Error ? e.message : String(e)}`, followUp: true };
      }
      return { ok: true, text: `Pressed ${action}.`, followUp: false };
    },
  };
}

export function setVolumeTool(keys: KeyPresser | null): ToolDef {
  return {
    name: 'set_volume',
    description: 'Change the PC volume: either an exact level, or up, down or mute. Give exactly one of level and change. (Russian: громкость, тише, громче)',
    params: {
      properties: {
        level: { type: 'integer', minimum: 0, maximum: 100, description: 'Volume percent, 0 to 100' },
        change: { type: 'string', enum: ['up', 'down', 'mute'], description: 'Step the volume or toggle mute' },
      },
      required: [],
    },
    async run(args) {
      const level = typeof args.level === 'number' ? args.level : undefined;
      const change = typeof args.change === 'string' ? (args.change as 'up' | 'down' | 'mute') : undefined;
      if ((level === undefined) === (change === undefined)) return { ok: false, text: 'Give either level or change.', followUp: true };
      if (!keys) return { ...NO_KEYS };
      try {
        for (const step of volumePlan({ level, change })) keys.press(step.vk, step.times);
      } catch (e) {
        return { ok: false, text: `Volume keys failed: ${e instanceof Error ? e.message : String(e)}`, followUp: true };
      }
      return { ok: true, text: level !== undefined ? `Volume set to about ${level}%.` : `Volume ${change}.`, followUp: false };
    },
  };
}
