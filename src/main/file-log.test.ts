import { describe, expect, it, vi } from 'vitest';
import { createFileLog, LOG_MAX_BYTES, teeConsole, type LogFs } from './file-log';

function fakeFs(initialSize: number | null = null) {
  const calls = { appended: [] as Array<[string, string]>, renamed: [] as Array<[string, string]>, dirs: [] as string[] };
  let size = initialSize;
  const fs: LogFs = {
    mkdir: (d) => void calls.dirs.push(d),
    size: () => size,
    append: (p, t) => {
      calls.appended.push([p, t]);
      size = (size ?? 0) + t.length;
    },
    rename: (a, b) => {
      calls.renamed.push([a, b]);
      size = null;
    }
  };
  return { fs, calls, setSize: (n: number | null) => (size = n) };
}

const fixed = (): Date => new Date(2026, 11, 16, 19, 5, 1, 123);

describe('file log', () => {
  it('writes timestamped lines with levels', () => {
    const { fs, calls } = fakeFs();
    const log = createFileLog('D:\\logs', fs, fixed);
    log.write('x');
    log.write('WARN x');
    expect(log.path).toMatch(/mochi\.log$/);
    expect(calls.appended[0]![1]).toBe('2026-12-16 19:05:01.123 x\n');
  });

  it('the profile folder (it holds the user name) never reaches the file', () => {
    const { fs, calls } = fakeFs();
    const log = createFileLog('D:\\logs', fs, fixed, 'C:\\Users\\Ivan');
    log.write("ERROR [config] EPERM: open 'C:\\Users\\Ivan\\AppData\\Roaming\\neko-companion\\config\\settings.json'");
    log.write('[setup] failed to load file:///C:/Users/Ivan/AppData/Local/Programs/Mochi/setup.html');
    log.write('lower case c:\\users\\ivan\\x');
    const text = calls.appended.map(([, t]) => t).join('');
    expect(text).not.toMatch(/ivan/i);
    expect(text).toContain('%USERPROFILE%\\AppData\\Roaming');
    expect(text).toContain('%USERPROFILE%/AppData/Local');
  });

  it('rotates to mochi.old.log at 1 MB, on start and while writing', () => {
    const a = fakeFs(LOG_MAX_BYTES);
    createFileLog('D:\\logs', a.fs, fixed);
    expect(a.calls.renamed).toHaveLength(1);
    expect(a.calls.renamed[0]![1]).toMatch(/mochi\.old\.log$/);

    const b = fakeFs(10);
    const log = createFileLog('D:\\logs', b.fs, fixed);
    expect(b.calls.renamed).toHaveLength(0);
    b.setSize(LOG_MAX_BYTES + 1);
    log.write('after');
    expect(b.calls.renamed).toHaveLength(1);
    expect(b.calls.appended.at(-1)![1]).toContain('after');
  });

  it('never throws when the file system fails', () => {
    const fs: LogFs = {
      mkdir: () => {
        throw new Error('no');
      },
      size: () => {
        throw new Error('no');
      },
      append: () => {
        throw new Error('no');
      },
      rename: () => {
        throw new Error('no');
      }
    };
    expect(() => createFileLog('D:\\logs', fs, fixed).write('x')).not.toThrow();
  });

  it('teeConsole keeps console output and adds the file line', () => {
    const { fs, calls } = fakeFs();
    const log = createFileLog('D:\\logs', fs, fixed);
    const orig = { log: console.log, info: console.info, warn: console.warn, error: console.error };
    const spies = {
      log: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn()
    };
    Object.assign(console, spies);
    try {
      teeConsole(log);
      console.log('a %s', 'b');
      console.warn('w');
      console.error('e', 1);
      expect(spies.log).toHaveBeenCalledWith('a %s', 'b');
      expect(spies.warn).toHaveBeenCalledWith('w');
      const lines = calls.appended.map((c) => c[1]);
      expect(lines).toContain('2026-12-16 19:05:01.123 a b\n');
      expect(lines).toContain('2026-12-16 19:05:01.123 WARN w\n');
      expect(lines).toContain('2026-12-16 19:05:01.123 ERROR e 1\n');
    } finally {
      Object.assign(console, orig);
    }
  });
});
