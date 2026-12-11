import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadWindowState, saveWindowState } from './window-state';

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
