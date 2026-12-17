import { describe, it, expect } from 'vitest';
import { TouchWords, parseTouch } from './touch-words';

const free = { enabled: true, chattiness: 'normal', snoozed: false, quiet: false, busy: false } as const;

describe('TouchWords', () => {
  it('speaks, then waits the chattiness gap', () => {
    for (const [chattiness, gap] of [['chatty', 60_000], ['normal', 180_000], ['quiet', 600_000]] as const) {
      const w = new TouchWords();
      expect(w.consider(0, { ...free, chattiness })).toBe('speak');
      expect(w.consider(gap - 1, { ...free, chattiness })).toBe('cooldown');
      expect(w.consider(gap, { ...free, chattiness })).toBe('speak');
    }
  });
  it('stays silent when disabled, snoozed, in quiet mode or busy, without using up the gap', () => {
    const w = new TouchWords();
    expect(w.consider(0, { ...free, enabled: false })).toBe('disabled');
    expect(w.consider(1, { ...free, snoozed: true })).toBe('snoozed');
    expect(w.consider(2, { ...free, quiet: true })).toBe('quiet');
    expect(w.consider(3, { ...free, busy: true })).toBe('busy');
    expect(w.consider(4, free)).toBe('speak');
  });
  it('checks in the documented order', () => {
    const w = new TouchWords();
    const all = { enabled: false, chattiness: 'normal', snoozed: true, quiet: true, busy: true } as const;
    expect(w.consider(0, all)).toBe('disabled');
    expect(w.consider(0, { ...all, enabled: true })).toBe('snoozed');
    expect(w.consider(0, { ...all, enabled: true, snoozed: false })).toBe('quiet');
    expect(w.consider(0, { ...all, enabled: true, snoozed: false, quiet: false })).toBe('busy');
  });
  it('a burst of pokes gives one line', () => {
    const w = new TouchWords();
    expect([0, 300, 600, 900].map((t) => w.consider(t, free))).toEqual(['speak', 'cooldown', 'cooldown', 'cooldown']);
  });
});

describe('parseTouch', () => {
  it('parses touches from the renderer and rejects the rest', () => {
    expect(parseTouch({ kind: 'pet' })).toEqual({ kind: 'pet' });
    expect(parseTouch({ kind: 'poke', where: 'head', count: 2 })).toEqual({ kind: 'poke', where: 'head', count: 2 });
    expect(parseTouch({ kind: 'poke', where: 'body', count: 1000 })).toEqual({ kind: 'poke', where: 'body', count: 99 });
    for (const bad of [null, 'pet', 42, {}, { kind: 'hug' }, { kind: 'poke', where: 'tail', count: 1 },
      { kind: 'poke', where: 'head', count: 0 }, { kind: 'poke', where: 'head', count: 2.5 }, { kind: 'poke', where: 'head' }]) {
      expect(parseTouch(bad)).toBeNull();
    }
  });
});
