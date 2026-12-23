import { totalmem, uptime } from 'node:os';
import type { ChatFn, Settings } from '../shared/types';
import type { LoadSampler } from './events/event-loop';
import { QUNS, type ForegroundInfo } from './events/fullscreen';
import type { Win32Probe } from './events/win32';
import { MemoryKeeper } from './memory/memory-keeper';
import type { MemoryStore, Reminder } from './memory/memory-store';
import { ReminderScheduler } from './memory/reminder-scheduler';
import { openAppTool, type AppLauncher } from './tools/apps';
import { factTools } from './tools/facts';
import { mediaControlTool, setVolumeTool, type KeyPresser } from './tools/media';
import { reminderTools } from './tools/reminders';
import { ToolRegistry } from './tools/registry';
import { lookAtScreenTool } from './tools/screen';
import { systemStatusTool } from './tools/status';
import { openUrlTool, webSearchTool } from './tools/web';

/**
 * A locked screen (QUNS 1) holds reminders; Windows quiet time does not ("be quiet for an hour" must not silence them).
 * "Away" is only "no keyboard or mouse for a while": watching a film or playing with a gamepad is not away,
 * so a fullscreen app (automatic quiet mode, or QUNS busy / D3D fullscreen / presentation) overrides it.
 */
export function canDeliverReminder(s: { busy: boolean; away: boolean; notificationState: number; quietAuto: boolean }): boolean {
  if (s.busy || s.notificationState === QUNS.notPresent) return false;
  const watching =
    s.quietAuto ||
    s.notificationState === QUNS.busy ||
    s.notificationState === QUNS.d3dFullscreen ||
    s.notificationState === QUNS.presentation;
  return !s.away || watching;
}

export interface Assistant {
  registry: ToolRegistry | null; // null when tools are switched off
  keeper: MemoryKeeper;
  scheduler: ReminderScheduler;
  close(): void;
}

export interface AssistantDeps {
  settings: Settings;
  store: MemoryStore;
  chat: ChatFn;
  probe: Win32Probe | null;
  /** The last foreground window that was not hers; used when she herself is in front (the user is typing to her). */
  lastOtherForeground?(): ForegroundInfo | null;
  launcher: AppLauncher;
  keys: KeyPresser | null;
  open(url: string): Promise<void>;
  capture(): Promise<string | null>;
  load: LoadSampler;
  nvidiaSmi(): Promise<string | null>;
  canSummarize(): boolean;
  canDeliver(): boolean;
  deliver(r: Reminder, missedAt: string | null): void;
  now(): number;
  setTimer(ms: number, cb: () => void): () => void;
  log(line: string): void;
}

/** Puts the tools, the memory and the reminder scheduler together so index.ts does not have to. */
export function createAssistant(deps: AssistantDeps): Assistant {
  const { settings, store, log } = deps;
  const keeper = new MemoryKeeper({ store, chat: deps.chat, now: deps.now, canSummarize: deps.canSummarize, log });
  const scheduler = new ReminderScheduler({
    store,
    now: deps.now,
    setTimer: deps.setTimer,
    canDeliver: deps.canDeliver,
    deliver: deps.deliver,
    log
  });

  let registry: ToolRegistry | null = null;
  if (settings.tools.enabled) {
    registry = new ToolRegistry(
      [
        openAppTool(deps.launcher),
        openUrlTool(deps.open),
        webSearchTool(deps.open, settings.tools.searchUrl),
        ...reminderTools(store, () => scheduler.changed()),
        mediaControlTool(deps.keys),
        setVolumeTool(deps.keys),
        systemStatusTool({
          load: deps.load,
          nvidiaSmi: deps.nvidiaSmi,
          uptimeS: () => uptime(),
          totalRamGiB: () => totalmem() / 1024 ** 3,
          wait: (ms) => new Promise<void>((r) => setTimeout(r, ms))
        }),
        lookAtScreenTool({
          foreground: () => {
            const fg = deps.probe?.foreground() ?? null;
            return fg && fg.pid === process.pid ? (deps.lastOtherForeground?.() ?? null) : fg;
          },
          rules: () => ({ apps: settings.events.ignoreApps, titleWords: settings.events.ignoreTitleWords }),
          capture: deps.capture
        }),
        ...factTools(store)
      ],
      log
    );
  }

  return { registry, keeper, scheduler, close: () => scheduler.stop() };
}
