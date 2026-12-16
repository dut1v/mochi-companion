import { describe, expect, it, vi } from 'vitest';
import { CharacterFile } from './character-file';

const GOOD = (n: string): string => `---\nname: ${n}\n---\nbody ${n}`;

function setup(initial: string | Error, mtime: number | null = 1) {
  const state = { content: initial as string | Error, mtime };
  const read = vi.fn(() => {
    if (state.content instanceof Error) throw state.content;
    return state.content;
  });
  const onBroken = vi.fn();
  const log = vi.fn();
  const file = new CharacterFile('c.md', { read, mtime: () => state.mtime, onBroken, log });
  return { state, read, onBroken, log, file };
}

describe('CharacterFile', () => {
  it('reloads the character only when the file changes', () => {
    const { state, read, file } = setup(GOOD('A'));
    expect(file.get().name).toBe('A');
    expect(file.get().name).toBe('A');
    expect(read).toHaveBeenCalledTimes(1);
    state.content = GOOD('B');
    state.mtime = 2;
    expect(file.get().name).toBe('B');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('keeps the last good character and reports a broken file once', () => {
    const { state, onBroken, log, file } = setup(GOOD('A'));
    file.get();
    state.content = 'no front matter';
    state.mtime = 2;
    expect(file.get().name).toBe('A');
    expect(file.get().name).toBe('A');
    expect(onBroken).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toMatch(/^\[brain\] character\.md is broken: /);
    state.mtime = 3;
    file.get();
    expect(onBroken).toHaveBeenCalledTimes(2);
  });

  it('falls back to Mochi when the first read fails', () => {
    const { onBroken, file } = setup(new Error('ENOENT'), null);
    expect(file.get()).toEqual({ name: 'Mochi', body: '' });
    expect(file.get()).toEqual({ name: 'Mochi', body: '' });
    expect(onBroken).toHaveBeenCalledTimes(1);
  });
});
