import { describe, expect, it } from 'vitest';
import { Director, type DirectorState } from './director';
import type { PcEvent } from '../events/types';

const base: DirectorState = {
  enabled: true,
  chattiness: 'normal',
  quiet: false,
  snoozedUntil: 0,
  doNotDisturb: false,
  busy: false,
  lastUserAt: -Infinity
};
const start = (app = 'steam.exe'): PcEvent => ({ kind: 'app-start', app });
const exit = (app = 'steam.exe'): PcEvent => ({ kind: 'app-exit', app });
const download: PcEvent = { kind: 'download-done', file: 'a.zip' };
const back: PcEvent = { kind: 'back', awayMs: 600_000 };
const min = 60_000;

describe('Director', () => {
  it('speaks the first event', () => {
    expect(new Director().consider(start(), 0, base)).toBe('speak');
  });

  it('keeps the global gap for normal chattiness', () => {
    const d = new Director();
    expect(d.consider(start(), 0, base)).toBe('speak');
    expect(d.consider(download, 9 * min, base)).toBe('gap');
    expect(d.consider(download, 10 * min, base)).toBe('speak');
  });

  it('keeps the global gap for chatty chattiness', () => {
    const s = { ...base, chattiness: 'chatty' as const };
    const d = new Director();
    expect(d.consider(start(), 0, s)).toBe('speak');
    expect(d.consider(download, 2 * min, s)).toBe('gap');
    expect(d.consider(download, 3 * min, s)).toBe('speak');
  });

  it('keeps the global gap for quiet chattiness', () => {
    const s = { ...base, chattiness: 'quiet' as const };
    const d = new Director();
    expect(d.consider(download, 0, s)).toBe('speak');
    expect(d.consider(back, 29 * min, s)).toBe('gap');
    expect(d.consider(back, 30 * min, s)).toBe('speak');
  });

  it('keeps the per-kind cooldown', () => {
    const d = new Director();
    expect(d.consider(start('a.exe'), 0, base)).toBe('speak');
    expect(d.consider(start('b.exe'), 11 * min, base)).toBe('cooldown');
    expect(d.consider(start('b.exe'), 15 * min, base)).toBe('speak');
  });

  it('keeps the same-app cooldown per kind, case-insensitively', () => {
    const d = new Director();
    expect(d.consider(start('steam.exe'), 0, base)).toBe('speak');
    expect(d.consider(exit('Steam.exe'), 20 * min, base)).toBe('speak');
    expect(d.consider(start('STEAM.EXE'), 40 * min, base)).toBe('cooldown');
    expect(d.consider(start('steam.exe'), 61 * min, base)).toBe('speak');
  });

  it('blocks in order', () => {
    const d = new Director();
    expect(d.consider(start(), 0, { ...base, enabled: false })).toBe('disabled');
    expect(d.consider(start(), 0, { ...base, quiet: true, snoozedUntil: 10 })).toBe('quiet');
    expect(d.consider(start(), 0, { ...base, snoozedUntil: 10 })).toBe('snoozed');
    expect(d.consider(start(), 0, { ...base, doNotDisturb: true })).toBe('dnd');
    expect(d.consider(start(), 0, { ...base, busy: true })).toBe('busy');
    expect(d.consider(start(), 100_000, { ...base, lastUserAt: 70_000 })).toBe('conversation');
    expect(d.consider(start(), 100_000, { ...base, lastUserAt: 39_000 })).toBe('speak');
  });

  it('quiet chattiness keeps only the important kinds', () => {
    const s = { ...base, chattiness: 'quiet' as const };
    const d = new Director();
    expect(d.consider(start(), 0, s)).toBe('chattiness');
    expect(d.consider({ kind: 'high-load', what: 'cpu' }, 0, s)).toBe('chattiness');
    expect(d.consider(back, 0, s)).toBe('speak');
  });

  it('first-today ignores the global gap', () => {
    const d = new Director();
    expect(d.consider(download, 0, base)).toBe('speak');
    expect(d.consider({ kind: 'first-today' }, min, base)).toBe('speak');
  });

  it('a blocked event does not use up a cooldown', () => {
    const d = new Director();
    expect(d.consider(start(), 0, { ...base, busy: true })).toBe('busy');
    expect(d.consider(start(), 1000, base)).toBe('speak');
  });
});
