// The real computer behind the setup: processes, disk, nvidia-smi and Ollama. The logic lives in parts.ts,
// setup-plan.ts and setup-service.ts; this file only adapts Node and Ollama to their small interfaces.
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statfsSync, statSync, writeFileSync } from 'node:fs';
import { totalmem } from 'node:os';
import { win32 } from 'node:path';
import { Ollama } from 'ollama';
import type { AppPaths } from '../app-paths';
import { findOllamaExe, listModels, pingOllama, startOllamaServe } from '../brain/ollama';
import { findHelper, findWhisperModels } from '../voice/helper-process';
import { downloadFile } from './download';
import { probeHardware, type Hardware } from './hardware';
import type { PartDeps } from './parts';
import type { Installed } from './setup-plan';

/** `name` in the first PATH folder that has it, or null. */
export function findOnPath(name: string, pathVar: string | undefined, exists: (p: string) => boolean): string | null {
  for (const raw of (pathVar ?? '').split(';')) {
    const dir = raw.trim().replace(/^"(.*)"$/, '$1');
    if (!dir) continue;
    const p = win32.join(dir, name);
    if (exists(p)) return p;
  }
  return null;
}

/** dir itself, or its nearest parent that exists (free space is read there before the folder is made). */
export function existingFolder(dir: string, exists: (p: string) => boolean): string {
  let p = win32.normalize(dir);
  while (!exists(p)) {
    const up = win32.dirname(p);
    if (up === p) return p;
    p = up;
  }
  return p;
}

export function tailLines(text: string, n: number): string {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .slice(-n)
    .join('\n');
}

/** Ollama reports each layer on its own; the window wants one bar for the whole model. */
export class PullProgress {
  private readonly layers = new Map<string, { done: number; total: number }>();

  add(r: { digest?: string; total?: number; completed?: number; status?: string }): { done: number | null; total: number | null } {
    if (r.digest && typeof r.total === 'number' && r.total > 0) {
      this.layers.set(r.digest, { done: Math.min(r.completed ?? 0, r.total), total: r.total });
    }
    if (this.layers.size === 0) return { done: null, total: null };
    let done = 0;
    let total = 0;
    for (const l of this.layers.values()) {
      done += l.done;
      total += l.total;
    }
    return { done, total };
  }
}

function nvidiaSmi(args: string[]): Promise<{ found: boolean; stdout: string | null }> {
  return new Promise((resolve) => {
    execFile('nvidia-smi', args, { timeout: 5000, windowsHide: true }, (err, stdout) => {
      if (err && (err as NodeJS.ErrnoException).code === 'ENOENT') resolve({ found: false, stdout: null });
      else resolve({ found: true, stdout: err ? null : stdout });
    });
  });
}

function freeDisk(dir: string): number | null {
  try {
    const s = statfsSync(existingFolder(dir, existsSync));
    return s.bavail * s.bsize;
  } catch {
    return null;
  }
}

function dirSize(dir: string): number {
  let sum = 0;
  let entries: import('node:fs').Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const e of entries) {
    const p = win32.join(dir, e.name);
    try {
      sum += e.isDirectory() ? dirSize(p) : statSync(p).size;
    } catch {
      // a file that went away while counting
    }
  }
  return sum;
}

const TAIL_LINES = 6;

/** Runs a program hidden; the tail of its output goes into the error text when it fails. */
function run(cmd: string, args: string[], o: { env?: Record<string, string>; cwd?: string; signal?: AbortSignal } = {}): Promise<{ code: number; tail: string }> {
  return new Promise((resolve, reject) => {
    if (o.signal?.aborted) {
      reject(new Error('cancelled'));
      return;
    }
    const child = spawn(cmd, args, { cwd: o.cwd, env: { ...process.env, ...o.env }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const keep = (b: Buffer): void => {
      out = tailLines(out + b.toString('utf8'), 50);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const onAbort = (): void => {
      child.kill();
    };
    o.signal?.addEventListener('abort', onAbort, { once: true });
    child.on('error', (err) => {
      o.signal?.removeEventListener('abort', onAbort);
      reject(err);
    });
    child.on('close', (code) => {
      o.signal?.removeEventListener('abort', onAbort);
      if (o.signal?.aborted) reject(new Error('cancelled'));
      else resolve({ code: code ?? -1, tail: tailLines(out, TAIL_LINES) });
    });
  });
}

function pull(host: string): PartDeps['pull'] {
  return async (model, onProgress, signal) => {
    if (signal.aborted) throw new Error('cancelled');
    const stream = await new Ollama({ host }).pull({ model, stream: true });
    const onAbort = (): void => stream.abort();
    signal.addEventListener('abort', onAbort, { once: true });
    const progress = new PullProgress();
    try {
      for await (const r of stream) {
        const p = progress.add(r);
        onProgress(p.done, p.total);
      }
    } catch (err) {
      if (signal.aborted) throw new Error('cancelled');
      throw err;
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
    if (signal.aborted) throw new Error('cancelled');
  };
}

/** Ollama's program: the usual per-user place, else PATH. */
export function locateOllama(): string | null {
  return findOllamaExe(process.env, existsSync) ?? findOnPath('ollama.exe', process.env['PATH'], existsSync);
}

export function realPartDeps(host: string, log: (line: string) => void): PartDeps {
  return {
    download: downloadFile,
    run,
    pull: pull(host),
    findOllamaExe: locateOllama,
    startOllama: (exe) => startOllamaServe(spawn, log, exe),
    ping: () => pingOllama(host),
    dirSize,
    exists: existsSync,
    remove: (p) => rmSync(p, { recursive: true, force: true }),
    mkdir: (p) => void mkdirSync(p, { recursive: true }),
    writeFile: (p, text) => {
      mkdirSync(win32.dirname(p), { recursive: true });
      writeFileSync(p, text, 'utf8');
    },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms))
  };
}

export function realProbe(downloadsDir: string): () => Promise<Hardware> {
  return () => probeHardware({ nvidiaSmi, totalMemBytes: totalmem, freeDisk, downloadsDir });
}

export function realInstalled(paths: AppPaths, host: string): () => Promise<Installed> {
  return async () => ({
    ollamaExe: locateOllama(),
    models: await listModels(host),
    voiceEnv: findHelper(paths, existsSync) !== null,
    whisper: findWhisperModels(paths, existsSync)
  });
}
