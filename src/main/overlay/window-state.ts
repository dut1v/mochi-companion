import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Point } from '../../shared/types';

export function loadWindowState(file: string): Point | null {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const { x, y } = raw as { x?: unknown; y?: unknown };
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return { x, y };
}

export function saveWindowState(file: string, pos: Point): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ x: pos.x, y: pos.y }), 'utf8');
}

export interface DebouncedSaver {
  /** Queues a save; a later call within delayMs replaces it. */
  schedule(): void;
  /** Runs a pending save now (no-op if none). */
  flush(): void;
  /** Drops a pending save. */
  cancel(): void;
}

/** Trailing-edge debounce around `save`, with an explicit flush for shutdown. */
export function createDebouncedSaver(save: () => void, delayMs: number): DebouncedSaver {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  return {
    schedule() {
      cancel();
      timer = setTimeout(() => {
        timer = undefined;
        save();
      }, delayMs);
    },
    flush() {
      if (timer === undefined) return;
      cancel();
      save();
    },
    cancel
  };
}
