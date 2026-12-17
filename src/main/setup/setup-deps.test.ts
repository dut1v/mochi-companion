import { describe, expect, it } from 'vitest';
import { existingFolder, findOnPath, PullProgress, tailLines } from './setup-deps';

describe('findOnPath', () => {
  it('the first PATH folder that has the program', () => {
    const has = (p: string) => p === 'C:\\b\\ollama.exe' || p === 'C:\\c\\ollama.exe';
    expect(findOnPath('ollama.exe', 'C:\\a;C:\\b;C:\\c', has)).toBe('C:\\b\\ollama.exe');
  });
  it('empty entries and quotes are skipped; nothing found gives null', () => {
    const has = (p: string) => p === 'C:\\Program Files\\O\\ollama.exe';
    expect(findOnPath('ollama.exe', ';"C:\\Program Files\\O";', has)).toBe('C:\\Program Files\\O\\ollama.exe');
    expect(findOnPath('ollama.exe', 'C:\\a', () => false)).toBeNull();
    expect(findOnPath('ollama.exe', undefined, () => true)).toBeNull();
  });
});

describe('existingFolder', () => {
  it('walks up to the nearest folder that exists', () => {
    const has = (p: string) => p === 'C:\\Users\\me\\AppData\\Local';
    expect(existingFolder('C:\\Users\\me\\AppData\\Local\\Mochi\\voice', has)).toBe('C:\\Users\\me\\AppData\\Local');
  });
  it('stops at the drive root', () => {
    expect(existingFolder('D:\\x\\y', () => false)).toBe('D:\\');
  });
});

describe('tailLines', () => {
  it('keeps the last non-empty lines', () => {
    expect(tailLines('a\n\nb\r\nc\n', 2)).toBe('b\nc');
    expect(tailLines('', 3)).toBe('');
  });
});

describe('PullProgress', () => {
  it('sums every layer so the bar does not jump back per layer', () => {
    const p = new PullProgress();
    expect(p.add({ status: 'pulling manifest' })).toEqual({ done: null, total: null });
    expect(p.add({ digest: 'a', total: 100, completed: 10 })).toEqual({ done: 10, total: 100 });
    expect(p.add({ digest: 'b', total: 50 })).toEqual({ done: 10, total: 150 });
    expect(p.add({ digest: 'a', total: 100, completed: 100 })).toEqual({ done: 100, total: 150 });
  });
});
