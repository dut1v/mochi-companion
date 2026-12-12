import { existsSync, statSync, watch } from 'node:fs';
import { join } from 'node:path';

export const PARTIAL_SUFFIXES = ['.crdownload', '.part', '.partial', '.tmp', '.download', '.opdownload'] as const;
export const SETTLE_MS = 3000;
export const RECENT_MS = 120_000;
export const ANNOUNCED_TTL_MS = 600_000;

/** Browser temp files, Office lock files and hidden files are never announced. */
export function isPartialDownload(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.startsWith('~$') || lower.startsWith('.') || PARTIAL_SUFFIXES.some((s) => lower.endsWith(s));
}

export interface FileStat {
  size: number;
  mtimeMs: number;
  isFile: boolean;
}

export interface DownloadDeps {
  stat(name: string): FileStat | null;
  exists(name: string): boolean;
  setTimer(ms: number, cb: () => void): () => void;
  now(): number;
  onDone(name: string): void;
}

interface Pending {
  cancel: () => void;
  size: number | null;
}

/** Decides when a file in the Downloads folder is a finished download. */
export class DownloadWatcher {
  private pending = new Map<string, Pending>();
  private announced = new Map<string, number>();

  constructor(private deps: DownloadDeps) {}

  changed(name: string): void {
    if (isPartialDownload(name)) return;
    const prev = this.pending.get(name);
    prev?.cancel();
    this.arm(name, prev?.size ?? null);
  }

  dispose(): void {
    for (const p of this.pending.values()) p.cancel();
    this.pending.clear();
  }

  private arm(name: string, size: number | null): void {
    const cancel = this.deps.setTimer(SETTLE_MS, () => this.check(name));
    this.pending.set(name, { cancel, size });
  }

  private check(name: string): void {
    const remembered = this.pending.get(name)?.size ?? null;
    this.pending.delete(name);
    const st = this.deps.stat(name);
    if (!st || !st.isFile || st.size === 0) return;
    if (st.size !== remembered) {
      this.arm(name, st.size);
      return;
    }
    if (PARTIAL_SUFFIXES.some((s) => this.deps.exists(name + s))) return;
    const now = this.deps.now();
    if (st.mtimeMs < now - RECENT_MS) return;
    const last = this.announced.get(name);
    if (last !== undefined && now - last < ANNOUNCED_TTL_MS) return;
    this.announced.set(name, now);
    this.deps.onDone(name);
  }
}

export function watchDownloads(
  dir: string,
  onDone: (file: string) => void,
  log: (line: string) => void,
): { close(): void } {
  const watcher = new DownloadWatcher({
    stat: (name) => {
      try {
        const s = statSync(join(dir, name));
        return { size: s.size, mtimeMs: s.mtimeMs, isFile: s.isFile() };
      } catch {
        return null;
      }
    },
    exists: (name) => existsSync(join(dir, name)),
    setTimer: (ms, cb) => {
      const t = setTimeout(cb, ms);
      return () => clearTimeout(t);
    },
    now: () => Date.now(),
    onDone,
  });
  try {
    const fsw = watch(dir, (_event, filename) => {
      if (filename) watcher.changed(String(filename));
    });
    fsw.on('error', (e) => log(`[events] downloads watcher error: ${e.message}`));
    return {
      close() {
        fsw.close();
        watcher.dispose();
      },
    };
  } catch (e) {
    watcher.dispose();
    log(`[events] downloads folder not watched: ${e instanceof Error ? e.message : String(e)}`);
    return { close() {} };
  }
}
