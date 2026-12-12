import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  ANNOUNCED_TTL_MS,
  DownloadWatcher,
  isPartialDownload,
  SETTLE_MS,
  watchDownloads,
  type FileStat,
} from './downloads';

function setup() {
  let clock = 1_000_000;
  const fs = new Map<string, FileStat>();
  const timers: { due: number; cb: () => void; live: boolean }[] = [];
  const done: string[] = [];
  const w = new DownloadWatcher({
    stat: (n) => fs.get(n) ?? null,
    exists: (n) => fs.has(n),
    setTimer: (ms, cb) => {
      const t = { due: clock + ms, cb, live: true };
      timers.push(t);
      return () => {
        t.live = false;
      };
    },
    now: () => clock,
    onDone: (n) => done.push(n),
  });
  const advance = (ms: number) => {
    const end = clock + ms;
    for (;;) {
      const next = timers.filter((t) => t.live && t.due <= end).sort((a, b) => a.due - b.due)[0];
      if (!next) break;
      next.live = false;
      clock = Math.max(clock, next.due);
      next.cb();
    }
    clock = end;
  };
  const file = (name: string, size: number, mtimeAgo = 0) =>
    fs.set(name, { size, mtimeMs: clock - mtimeAgo, isFile: true });
  return { w, fs, done, advance, file, now: () => clock };
}

describe('isPartialDownload', () => {
  it('partial names', () => {
    expect(['x.CRDOWNLOAD', 'y.part', '~$doc.docx', '.hidden'].map(isPartialDownload)).toEqual([true, true, true, true]);
    expect(['x.zip', 'notes.tmp.txt'].map(isPartialDownload)).toEqual([false, false]);
  });
});

describe('DownloadWatcher', () => {
  it('chrome: .crdownload renamed to the final name is announced once', () => {
    const s = setup();
    s.file('a.zip.crdownload', 50);
    for (let i = 0; i < 3; i++) s.w.changed('a.zip.crdownload');
    s.advance(10 * SETTLE_MS);
    expect(s.done).toEqual([]);
    s.fs.delete('a.zip.crdownload');
    s.file('a.zip', 100);
    s.w.changed('a.zip');
    s.advance(SETTLE_MS);
    expect(s.done).toEqual([]);
    s.advance(SETTLE_MS);
    expect(s.done).toEqual(['a.zip']);
    s.advance(10 * SETTLE_MS);
    expect(s.done).toEqual(['a.zip']);
  });

  it('a still-growing file waits', () => {
    const s = setup();
    s.file('big.iso', 100);
    s.w.changed('big.iso');
    s.advance(SETTLE_MS);
    s.file('big.iso', 200);
    s.w.changed('big.iso');
    s.advance(SETTLE_MS);
    expect(s.done).toEqual([]);
    s.advance(SETTLE_MS);
    expect(s.done).toEqual(['big.iso']);
  });

  it('firefox: the empty placeholder next to .part is not announced', () => {
    const s = setup();
    s.file('b.pdf', 0);
    s.file('b.pdf.part', 300);
    s.w.changed('b.pdf');
    s.advance(5 * SETTLE_MS);
    expect(s.done).toEqual([]);
    s.fs.delete('b.pdf.part');
    s.file('b.pdf', 500);
    s.w.changed('b.pdf');
    s.advance(2 * SETTLE_MS);
    expect(s.done).toEqual(['b.pdf']);
  });

  it('a sibling partial file blocks the announcement even with a stable size', () => {
    const s = setup();
    s.file('c.zip', 10);
    s.file('c.zip.crdownload', 10);
    s.w.changed('c.zip');
    s.advance(2 * SETTLE_MS);
    expect(s.done).toEqual([]);
  });

  it('old files are skipped', () => {
    const s = setup();
    s.file('old.zip', 10, 10 * 60_000);
    s.w.changed('old.zip');
    s.advance(2 * SETTLE_MS);
    expect(s.done).toEqual([]);
  });

  it('repeats are skipped within the TTL and allowed after it', () => {
    const s = setup();
    s.file('r.zip', 10);
    s.w.changed('r.zip');
    s.advance(2 * SETTLE_MS);
    s.w.changed('r.zip');
    s.advance(2 * SETTLE_MS);
    expect(s.done).toEqual(['r.zip']);
    s.advance(ANNOUNCED_TTL_MS);
    s.file('r.zip', 10);
    s.w.changed('r.zip');
    s.advance(2 * SETTLE_MS);
    expect(s.done).toEqual(['r.zip', 'r.zip']);
  });

  it('a missing or non-file entry stops quietly', () => {
    const s = setup();
    s.w.changed('ghost.zip');
    s.fs.set('dir', { size: 10, mtimeMs: s.now(), isFile: false });
    s.w.changed('dir');
    s.advance(5 * SETTLE_MS);
    expect(s.done).toEqual([]);
  });

  it('dispose cancels pending checks', () => {
    const s = setup();
    s.file('d.zip', 10);
    s.w.changed('d.zip');
    s.w.dispose();
    s.advance(10 * SETTLE_MS);
    expect(s.done).toEqual([]);
  });
});

describe('watchDownloads', () => {
  it('a missing folder is logged, not thrown', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'neko-dl-'));
    try {
      const log = vi.fn();
      const h = watchDownloads(join(tmp, 'nope'), vi.fn(), log);
      expect(log).toHaveBeenCalledWith(expect.stringContaining('downloads folder not watched'));
      h.close();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('an existing folder can be watched and closed', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'neko-dl-'));
    try {
      const log = vi.fn();
      const h = watchDownloads(tmp, vi.fn(), log);
      expect(log).not.toHaveBeenCalled();
      h.close();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
