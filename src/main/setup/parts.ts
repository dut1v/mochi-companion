import { win32 } from 'node:path';
import { voiceReadyMarker, whisperReadyMarker } from '../app-paths';
import type { downloadFile } from './download';
import { SIZES } from './setup-plan';

export const OLLAMA_SETUP_URL = 'https://ollama.com/download/OllamaSetup.exe';
export const UV_VERSION = '0.13.17';
export const UV_ZIP_URL = `https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/uv-x86_64-pc-windows-msvc.zip`;
/** From that release's uv-x86_64-pc-windows-msvc.zip.sha256 (checked against the real file). */
export const UV_ZIP_SHA256 = '36f0b1614657755db8782842a627bc56f293a6275cfc5d14fa2d62b215646a55';

/** done/total null: no numbers for this phase (the window shows a busy bar). phase is a short English id. */
export interface Progress {
  done: number | null;
  total: number | null;
  phase: string;
}

export function ollamaInstallerArgs(): string[] {
  return ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'];
}

/** uv keeps its Python and its package cache in the downloads folder (a retry reuses the cache). */
export function uvEnv(downloadsDir: string): Record<string, string> {
  return {
    UV_PYTHON_INSTALL_DIR: win32.join(downloadsDir, 'python'),
    UV_CACHE_DIR: win32.join(downloadsDir, 'uv-cache'),
    UV_PYTHON_PREFERENCE: 'only-managed'
  };
}

/** --allow-existing: a retry after a failed package install keeps the env it already made. */
export function uvVenvArgs(downloadsDir: string): string[] {
  return ['venv', '--allow-existing', '--python', '3.12', win32.join(downloadsDir, 'voice')];
}

export function uvPipArgs(downloadsDir: string, helperDir: string, nvidia: boolean): string[] {
  return [
    'pip', 'install', '--python', win32.join(downloadsDir, 'voice', 'Scripts', 'python.exe'),
    '-r', win32.join(helperDir, 'requirements.txt'),
    ...(nvidia ? ['-r', win32.join(helperDir, 'requirements-cuda.txt')] : [])
  ];
}

/**
 * Hugging Face cache layout under the folder given as the first argument, the same one
 * helper/neko_helper/stt.py reads with local_files_only. The folder is an argument, never
 * part of the code: a profile path like C:\Users\O'Neil would break a Python string.
 */
export function whisperDownloadCode(size: 'small' | 'medium'): string {
  return `import sys; from faster_whisper import download_model; download_model('${size}', cache_dir=sys.argv[1])`;
}

export interface PartDeps {
  download: typeof downloadFile;
  /** tail: the last lines of the program's output, for the error text. */
  run(cmd: string, args: string[], o?: { env?: Record<string, string>; cwd?: string; signal?: AbortSignal }): Promise<{ code: number; tail: string }>;
  pull(model: string, onProgress: (completed: number | null, total: number | null) => void, signal: AbortSignal): Promise<void>;
  findOllamaExe(): string | null;
  startOllama(exe: string): void;
  ping(): Promise<boolean>;
  dirSize(dir: string): number;
  exists(p: string): boolean;
  remove(p: string): void;
  /** Creates the folder and its parents; an existing one is fine. */
  mkdir(p: string): void;
  writeFile(p: string, text: string): void;
  sleep(ms: number): Promise<void>;
}

export interface Parts {
  installOllama(p: (s: Progress) => void, signal: AbortSignal): Promise<void>;
  pullModel(name: string, p: (s: Progress) => void, signal: AbortSignal): Promise<void>;
  installVoice(nvidia: boolean, p: (s: Progress) => void, signal: AbortSignal): Promise<void>;
  downloadWhisper(size: 'small' | 'medium', p: (s: Progress) => void, signal: AbortSignal): Promise<void>;
}

const OLLAMA_APPEAR_MS = 120_000;
const OLLAMA_PING_MS = 30_000;
const POLL_MS = 1000;

function cancelled(signal: AbortSignal): void {
  if (signal.aborted) throw new Error('cancelled');
}

export function createParts(deps: PartDeps, dirs: { downloadsDir: string; helperDir: string }): Parts {
  const d = dirs.downloadsDir;
  const tmp = win32.join(d, 'tmp');
  const uvExe = win32.join(d, 'uv', 'uv.exe');
  const voicePython = win32.join(d, 'voice', 'Scripts', 'python.exe');
  const whisperDir = win32.join(d, 'whisper');

  /** Polls until check() is true or ms pass; false on timeout. */
  async function waitFor(check: () => boolean | Promise<boolean>, ms: number, signal: AbortSignal): Promise<boolean> {
    for (let waited = 0; ; waited += POLL_MS) {
      cancelled(signal);
      if (await check()) return true;
      if (waited >= ms) return false;
      await deps.sleep(POLL_MS);
    }
  }

  async function runOk(what: string, cmd: string, args: string[], o: { env?: Record<string, string>; signal: AbortSignal }): Promise<void> {
    const r = await deps.run(cmd, args, o);
    cancelled(o.signal);
    if (r.code !== 0) throw new Error(`${what} failed (code ${r.code})${r.tail ? `: ${r.tail}` : ''}`);
  }

  return {
    async installOllama(p, signal) {
      const setup = win32.join(tmp, 'OllamaSetup.exe');
      await deps.download({ url: OLLAMA_SETUP_URL, dest: setup, signal, onProgress: (done, total) => p({ done, total, phase: 'downloading' }) });
      p({ done: null, total: null, phase: 'installing' });
      const r = await deps.run(setup, ollamaInstallerArgs(), { signal });
      cancelled(signal);
      if (r.code !== 0) throw new Error(`Ollama setup failed (code ${r.code})`);
      let exe: string | null = null;
      const appeared = await waitFor(() => (exe = deps.findOllamaExe()) !== null, OLLAMA_APPEAR_MS, signal);
      if (!appeared || exe === null) throw new Error('Ollama did not appear after setup');
      p({ done: null, total: null, phase: 'starting' });
      deps.startOllama(exe);
      if (!(await waitFor(() => deps.ping(), OLLAMA_PING_MS, signal))) throw new Error('Ollama did not start');
      deps.remove(setup);
    },

    async pullModel(name, p, signal) {
      // Installed but not running (it failed to start with Mochi): start it, the pull needs it.
      if (!(await deps.ping())) {
        const exe = deps.findOllamaExe();
        if (exe === null) throw new Error('Ollama is not installed');
        p({ done: null, total: null, phase: 'starting' });
        deps.startOllama(exe);
        if (!(await waitFor(() => deps.ping(), OLLAMA_PING_MS, signal))) throw new Error('Ollama did not start');
      }
      await deps.pull(name, (done, total) => p({ done, total, phase: 'downloading' }), signal);
    },

    async installVoice(nvidia, p, signal) {
      const env = uvEnv(d);
      if (!deps.exists(uvExe)) {
        const zip = win32.join(tmp, 'uv.zip');
        await deps.download({ url: UV_ZIP_URL, dest: zip, sha256: UV_ZIP_SHA256, signal, onProgress: (done, total) => p({ done, total, phase: 'uv' }) });
        deps.mkdir(win32.join(d, 'uv'));
        await runOk('Unpacking uv', 'tar.exe', ['-xf', zip, '-C', win32.join(d, 'uv')], { signal });
        deps.remove(zip);
      }
      p({ done: null, total: null, phase: 'python' });
      await runOk('Python setup', uvExe, uvVenvArgs(d), { env, signal });
      p({ done: null, total: null, phase: 'packages' });
      await runOk('Package install', uvExe, uvPipArgs(d, dirs.helperDir, nvidia), { env, signal });
      deps.writeFile(voiceReadyMarker(d), 'ok\n');
    },

    async downloadWhisper(size, p, signal) {
      const total = size === 'small' ? SIZES.whisperSmall : SIZES.whisperMedium;
      const modelDir = win32.join(whisperDir, `models--Systran--faster-whisper-${size}`);
      let running = true;
      const ticker = (async () => {
        while (running) {
          p({ done: Math.min(deps.dirSize(modelDir), total), total, phase: 'downloading' });
          await deps.sleep(POLL_MS);
        }
      })();
      try {
        await runOk('Whisper download', voicePython, ['-c', whisperDownloadCode(size), whisperDir], {
          env: { HF_HUB_DISABLE_TELEMETRY: '1' },
          signal
        });
      } finally {
        running = false;
        await ticker;
      }
      deps.writeFile(whisperReadyMarker(d, size), 'ok\n');
    }
  };
}
