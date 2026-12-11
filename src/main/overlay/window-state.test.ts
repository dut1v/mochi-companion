import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDebouncedSaver, loadWindowState, saveWindowState } from './window-state';

describe('window state', () => {
  let tmp: string;
  let f: string;
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'neko-'));
    f = join(tmp, 'window.json');
  });

  it('returns null for a missing file', () => {
    expect(loadWindowState(join(tmp, 'missing.json'))).toBeNull();
  });

  it('round-trips a position', () => {
    saveWindowState(f, { x: 10, y: 20 });
    expect(loadWindowState(f)).toEqual({ x: 10, y: 20 });
  });

  it('creates the parent directory when saving', () => {
    const nested = join(tmp, 'a', 'b', 'window.json');
    saveWindowState(nested, { x: 1, y: 2 });
    expect(loadWindowState(nested)).toEqual({ x: 1, y: 2 });
  });

  it('returns null for garbage or wrong types', () => {
    writeFileSync(f, 'garbage');
    expect(loadWindowState(f)).toBeNull();
    writeFileSync(f, '{"x":"a","y":1}');
    expect(loadWindowState(f)).toBeNull();
  });
});

describe('createDebouncedSaver', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('saves once after the delay, collapsing repeated schedules', () => {
    const save = vi.fn();
    const s = createDebouncedSaver(save, 500);
    s.schedule();
    vi.advanceTimersByTime(300);
    s.schedule();
    vi.advanceTimersByTime(300);
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('flush saves a pending change immediately and only once', () => {
    const save = vi.fn();
    const s = createDebouncedSaver(save, 500);
    s.schedule();
    s.flush();
    expect(save).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('flush is a no-op with nothing pending; cancel drops a pending save', () => {
    const save = vi.fn();
    const s = createDebouncedSaver(save, 500);
    s.flush();
    expect(save).not.toHaveBeenCalled();
    s.schedule();
    s.cancel();
    vi.advanceTimersByTime(1000);
    expect(save).not.toHaveBeenCalled();
  });
});
