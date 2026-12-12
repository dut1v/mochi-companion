import type { HelperHealth } from '../../shared/types';

export const HEALTH_POLL_MS = 10_000;

/** What counts as a change: up/down and which engines are ready. `loaded` is ignored on purpose (quiet mode unloads Whisper). */
export function healthKey(h: HelperHealth | null): string {
  return h ? `up:${h.stt.ready}:${h.tts.ready}` : 'down';
}

export interface HealthWatcherDeps {
  ping(): Promise<HelperHealth | null>;
  onChange(h: HelperHealth | null): void;
  setTimer(ms: number, cb: () => void): () => void;
  log(line: string): void;
}

/** Keeps polling the helper after startup so a late or dead helper is noticed. */
export class HealthWatcher {
  private key = 'down';
  private cancel: (() => void) | null = null;
  private running = false;

  constructor(private readonly deps: HealthWatcherDeps) {}

  start(initial: HelperHealth | null): void {
    this.stop();
    this.running = true;
    this.key = healthKey(initial);
    this.arm();
  }

  stop(): void {
    this.running = false;
    this.cancel?.();
    this.cancel = null;
  }

  private arm(): void {
    this.cancel = this.deps.setTimer(HEALTH_POLL_MS, () => {
      this.cancel = null;
      void this.poll();
    });
  }

  private async poll(): Promise<void> {
    let h: HelperHealth | null;
    try {
      h = await this.deps.ping();
    } catch {
      h = null;
    }
    if (!this.running) return;
    const key = healthKey(h);
    if (key !== this.key) {
      this.key = key;
      this.deps.log(`[helper] health changed: ${key}`);
      try {
        this.deps.onChange(h);
      } catch (e) {
        this.deps.log(`[helper] health onChange failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (this.running) this.arm();
  }
}
