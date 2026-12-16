import { appendFileSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { format } from 'node:util';

export const LOG_MAX_BYTES = 1_000_000;

export interface LogFs {
  mkdir(dir: string): void;
  size(path: string): number | null;
  append(path: string, text: string): void;
  rename(from: string, to: string): void;
}

export interface FileLog {
  readonly path: string;
  /** `line` is the text after the timestamp (it may start with a level such as "WARN "). */
  write(line: string): void;
}

const realFs: LogFs = {
  mkdir: (dir) => void mkdirSync(dir, { recursive: true }),
  size: (path) => {
    try {
      return statSync(path).size;
    } catch {
      return null;
    }
  },
  append: (path, text) => appendFileSync(path, text, 'utf8'),
  rename: (from, to) => {
    rmSync(to, { force: true });
    renameSync(from, to);
  }
};

const pad = (n: number, w = 2): string => String(n).padStart(w, '0');

function stamp(d: Date): string {
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
  );
}

/** Log file `dir\mochi.log`; at 1 MB it becomes `mochi.old.log`. A failing file system makes the log silent, never throws. */
export function createFileLog(dir: string, fs: LogFs = realFs, now: () => Date = () => new Date()): FileLog {
  const path = join(dir, 'mochi.log');
  const oldPath = join(dir, 'mochi.old.log');
  const rotate = (): void => {
    const size = fs.size(path);
    if (size !== null && size >= LOG_MAX_BYTES) fs.rename(path, oldPath);
  };
  try {
    fs.mkdir(dir);
    rotate();
  } catch {
    /* the log stays silent */
  }
  return {
    path,
    write(line) {
      try {
        rotate();
        fs.append(path, `${stamp(now())} ${line}\n`);
      } catch {
        /* the log stays silent */
      }
    }
  };
}

/** console.log/info/warn/error keep working and also write to the file. Call once. */
export function teeConsole(log: FileLog): void {
  const wrap = (method: 'log' | 'info' | 'warn' | 'error', level: string): void => {
    const original = console[method].bind(console) as (...args: unknown[]) => void;
    console[method] = (...args: unknown[]): void => {
      original(...args);
      log.write(level + format(...args));
    };
  };
  wrap('log', '');
  wrap('info', '');
  wrap('warn', 'WARN ');
  wrap('error', 'ERROR ');
}
