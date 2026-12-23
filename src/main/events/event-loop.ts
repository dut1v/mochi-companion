import { cpus, freemem, totalmem } from 'node:os';
import type { Chattiness, EventsSettings, QuietSettings } from '../../shared/types';
import { Director, SNOOZE_MS, type DirectorState } from '../director/director';
import type { QuietMode } from '../quiet/quiet-mode';
import { AppTracker } from './app-tracker';
import { FocusTracker, type Activity } from './focus-tracker';
import { isDoNotDisturb, isFullscreenState, isFullscreenWindow, type ForegroundInfo } from './fullscreen';
import { isIgnored } from './ignore';
import { cpuBusy, LoadTracker, type CpuTimes } from './load-tracker';
import type { PresenceTracker } from './presence-tracker';
import { APP_EVENT_EXEMPT, type PcEvent } from './types';
import type { Win32Probe } from './win32';

export const FAST_POLL_MS = 1500;
export const SLOW_POLL_MS = 5000;
export const QUIET_END_MIN_MS = 600_000;

export interface LoadSampler {
  sample(): { cpu: number; freeRam: number };
}

/** First call reports cpu 0 (no previous snapshot); later calls use the delta between snapshots. */
export function createLoadSampler(): LoadSampler {
  let prev: CpuTimes[] | null = null;
  return {
    sample() {
      const next = cpus().map((c) => ({ ...c.times }));
      const cpu = prev ? cpuBusy(prev, next) : 0;
      prev = next;
      const total = totalmem();
      return { cpu, freeRam: total > 0 ? freemem() / total : 1 };
    },
  };
}

/** One look at the foreground window, for the diary. No title: it never leaves the loop. */
export interface FrontSample {
  now: number;
  idleMs: number;
  /** null: nothing, her own window, a part of Windows, or a window the user told her to ignore. */
  front: { app: string; pid: number } | null;
  /** The window covers its whole monitor. */
  fullscreen: boolean;
}

export interface EventLoopDeps {
  probe: Win32Probe | null;
  idleMs(): number;
  load: LoadSampler;
  now(): number;
  date(): Date;
  selfPid: number;
  events: EventsSettings;
  quietSettings: QuietSettings;
  presence: PresenceTracker;
  director: Director;
  speaker: { speak(e: PcEvent): Promise<boolean> };
  quiet: Pick<QuietMode, 'sample' | 'tick' | 'active'>;
  runner: { readonly busy: boolean; readonly lastUserTurnAt: number };
  setDozing(on: boolean): void;
  /** Called on every fast poll. */
  watch?(s: FrontSample): void;
  log(line: string): void;
}

/** Composes samples -> trackers -> director -> speaker, and feeds quiet mode and dozing. No timers except start(). */
export class EventLoop {
  private readonly focus = new FocusTracker();
  private readonly apps = new AppTracker();
  private readonly load = new LoadTracker();
  private lastState = 0;
  private userActiveAt = -Infinity;
  private snoozedUntil = 0;
  private dozing = false;
  private gameRunning = false;
  private fullscreenSeen = false;
  private failed = new Set<string>();
  private lastOther: ForegroundInfo | null = null;
  private _chattiness: Chattiness;
  private fastTimer: ReturnType<typeof setInterval> | null = null;
  private slowTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly deps: EventLoopDeps) {
    this._chattiness = deps.events.chattiness;
  }

  get chattiness(): Chattiness {
    return this._chattiness;
  }

  get snoozed(): boolean {
    return this.snoozedUntil > this.deps.now();
  }

  /** When her silence ends, or null: she is not silent. */
  get silentUntil(): number | null {
    return this.snoozed ? this.snoozedUntil : null;
  }

  setChattiness(c: Chattiness): void {
    this._chattiness = c;
  }

  snooze(on: boolean): void {
    this.snoozedUntil = on ? this.deps.now() + SNOOZE_MS : 0;
  }

  userActive(): void {
    this.userActiveAt = this.deps.now();
  }

  activity(): Activity | null {
    return this.focus.activity(this.deps.now());
  }

  /** The last foreground window that was not her own, ignored or not: what is behind her while the user types to her. */
  lastOtherForeground(): ForegroundInfo | null {
    return this.lastOther;
  }

  private rules() {
    return { apps: this.deps.events.ignoreApps, titleWords: this.deps.events.ignoreTitleWords };
  }

  private ignored(app: string, title: string): boolean {
    return isIgnored(app, title, this.rules());
  }

  pollFast(): void {
    const now = this.deps.now();
    const fg = this.deps.probe?.foreground() ?? null;
    // Privacy: the current app AND current title are checked on every poll.
    const trackable =
      fg !== null && fg.app !== '' && !this.ignored(fg.app, fg.title) && !APP_EVENT_EXEMPT.includes(fg.app.toLowerCase());
    const fsIgnored = this.deps.quietSettings.ignoreFullscreenApps.map((a) => a.toLowerCase());
    const covers = fg !== null && !fsIgnored.includes(fg.app.toLowerCase()) && isFullscreenWindow(fg, this.deps.selfPid);
    const fullscreen = covers || isFullscreenState(this.lastState);
    this.fullscreenSeen = fullscreen;
    this.deps.quiet.sample({ fullscreen, gameRunning: this.gameRunning }, now);
    this.deps.quiet.tick(now);
    if (fg !== null && fg.pid !== this.deps.selfPid) this.lastOther = fg;
    const front = trackable && fg && fg.pid !== this.deps.selfPid ? { app: fg.app, pid: fg.pid } : null;
    this.guard('watch', () => this.deps.watch?.({ now, idleMs: this.deps.idleMs(), front, fullscreen: front !== null && covers }));
    // Mochi's own window (typing to her) must not touch the focus state at all.
    if (fg !== null && fg.pid === this.deps.selfPid) return;
    const events = this.focus.update(trackable && fg ? { app: fg.app, title: fg.title } : null, now);
    for (const e of events) this.handle(e);
  }

  pollSlow(): void {
    const now = this.deps.now();
    const probe = this.deps.probe;
    this.lastState = probe?.notificationState() ?? 0;
    const apps = probe?.windowApps((t) => isIgnored('', t, this.rules())) ?? [];
    const games = this.deps.quietSettings.games.map((g) => g.toLowerCase()).filter((g) => g !== '');
    this.gameRunning = apps.some((a) => games.includes(a.toLowerCase()));

    const visible = apps.filter((a) => !this.ignored(a, ''));
    for (const e of this.apps.update(visible, now)) this.handle(e);

    for (const e of this.deps.presence.update(this.deps.idleMs(), this.deps.date())) this.handle(e);
    if (this.deps.presence.dozing !== this.dozing) {
      this.dozing = this.deps.presence.dozing;
      this.deps.setDozing(this.dozing);
    }

    for (const e of this.load.update(this.deps.load.sample(), now)) this.handle(e);
  }

  emit(e: PcEvent): void {
    this.handle(e);
  }

  quietEnded(ms: number): void {
    if (ms >= QUIET_END_MIN_MS) this.handle({ kind: 'quiet-end', ms });
  }

  start(): void {
    this.stop();
    this.fastTimer = setInterval(() => this.guard('fast', () => this.pollFast()), FAST_POLL_MS);
    this.slowTimer = setInterval(() => this.guard('slow', () => this.pollSlow()), SLOW_POLL_MS);
    // Fast first: a fullscreen game is seen before the first greeting can start.
    this.guard('fast', () => this.pollFast());
    this.guard('slow', () => this.pollSlow());
  }

  stop(): void {
    if (this.fastTimer) clearInterval(this.fastTimer);
    if (this.slowTimer) clearInterval(this.slowTimer);
    this.fastTimer = null;
    this.slowTimer = null;
  }

  private guard(kind: string, fn: () => void): void {
    try {
      fn();
    } catch (err) {
      if (this.failed.has(kind)) return;
      this.failed.add(kind);
      this.deps.log(`[events] poll failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private state(): DirectorState {
    return {
      enabled: this.deps.events.enabled,
      chattiness: this._chattiness,
      // Also true during the 3 s enter window, so no line starts just before quiet mode hides her.
      quiet:
        this.deps.quiet.active ||
        this.gameRunning ||
        (this.fullscreenSeen && this.deps.quietSettings.autoFullscreen),
      snoozedUntil: this.snoozedUntil,
      doNotDisturb: isDoNotDisturb(this.lastState),
      busy: this.deps.runner.busy,
      lastUserAt: Math.max(this.userActiveAt, this.deps.runner.lastUserTurnAt),
    };
  }

  private handle(e: PcEvent): void {
    const verdict = this.deps.director.consider(e, this.deps.now(), this.state());
    // App name only; window titles are never logged.
    const who = 'app' in e ? ` ${e.app}` : '';
    this.deps.log(`[director] ${e.kind}${who} → ${verdict}`);
    if (verdict !== 'speak') return;
    this.deps.speaker.speak(e).catch((err: unknown) => {
      this.deps.log(`[events] speak failed: ${err instanceof Error ? err.message : String(err)}`);
    });
  }
}
