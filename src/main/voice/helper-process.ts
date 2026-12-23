import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { win32 } from 'node:path';
import { voiceReadyMarker, whisperReadyMarker, type AppPaths } from '../app-paths';
import type { HelperHealth, VoiceSettings } from '../../shared/types';
import type { HelperClient } from './helper-client';

export interface HelperCommand {
  command: string;
  args: string[];
  cwd: string;
}

/** Where the voice helper's pieces are. Built by findHelper; null there means the helper is not installed. */
export interface HelperLocation {
  python: string;
  cwd: string;
  whisperDir: string;
  kokoroDir: string;
}

/**
 * The first-setup window installs Python into <downloads>\voice and Whisper into <downloads>\whisper; those win,
 * but only once their ready marker is there (a half-done install does not count).
 * Only the dev copy may fall back to the project's helper\.venv and resources\whisper (from setup-voice.ps1).
 */
export function findHelper(paths: AppPaths, exists: (p: string) => boolean): HelperLocation | null {
  const downloadedPython = win32.join(paths.downloadsDir, 'voice', 'Scripts', 'python.exe');
  const devPython = win32.join(paths.appRoot, 'helper', '.venv', 'Scripts', 'python.exe');
  const downloadedReady = exists(voiceReadyMarker(paths.downloadsDir)) && exists(downloadedPython);
  const python = downloadedReady ? downloadedPython : !paths.packaged && exists(devPython) ? devPython : null;
  if (python === null) return null;
  const downloadedWhisper = win32.join(paths.downloadsDir, 'whisper');
  const hasDownloadedWhisper = (['small', 'medium'] as const).some((size) => exists(whisperReadyMarker(paths.downloadsDir, size)));
  return {
    python,
    cwd: win32.join(paths.contentRoot, 'helper'),
    whisperDir: hasDownloadedWhisper || paths.packaged ? downloadedWhisper : win32.join(paths.appRoot, 'resources', 'whisper'),
    kokoroDir: win32.join(paths.contentRoot, 'resources', 'voice')
  };
}

/** Whisper sizes already there: downloaded ones by their ready marker; the dev copy also has the project's resources\whisper. */
export function findWhisperModels(paths: AppPaths, exists: (p: string) => boolean): ('small' | 'medium')[] {
  return (['small', 'medium'] as const).filter(
    (size) =>
      exists(whisperReadyMarker(paths.downloadsDir, size)) ||
      (!paths.packaged && exists(win32.join(paths.appRoot, 'resources', 'whisper', `models--Systran--faster-whisper-${size}`)))
  );
}

export function buildHelperCommand(voice: VoiceSettings, loc: HelperLocation): HelperCommand {
  return {
    command: loc.python,
    cwd: loc.cwd,
    args: [
      '-m', 'neko_helper', '--port', String(voice.port),
      ...(voice.mode === 'speech'
        ? [
            '--kokoro-model', win32.join(loc.kokoroDir, 'kokoro-v1.0.onnx'),
            '--kokoro-voices', win32.join(loc.kokoroDir, 'voices-v1.0.bin')
          ]
        : []),
      '--whisper-model', voice.whisperModel,
      '--whisper-dir', loc.whisperDir
    ]
  };
}

export interface WaitOptions {
  timeoutMs: number;
  intervalMs: number;
  exited(): boolean;
  sleep?(ms: number): Promise<void>;
  now?(): number;
}

export async function waitForHealth(
  ping: () => Promise<HelperHealth | null>,
  opts: WaitOptions
): Promise<HelperHealth | null> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  const deadline = now() + opts.timeoutMs;
  while (!opts.exited()) {
    const h = await ping();
    if (h) return h;
    if (opts.exited() || now() >= deadline) return null;
    await sleep(opts.intervalMs);
  }
  return null;
}

export interface HelperHandle {
  ready: Promise<HelperHealth | null>;
  stop(): void;
}

/** The helper's own lines already start with "[helper]"; uvicorn's do not. */
function tagged(line: string): string {
  return line.startsWith('[helper]') ? line : `[helper] ${line}`;
}

function pipeLines(stream: NodeJS.ReadableStream | null): void {
  if (!stream) return;
  let rest = '';
  stream.setEncoding?.('utf8');
  stream.on('data', (chunk: string) => {
    rest += chunk;
    const lines = rest.split(/\r?\n/);
    rest = lines.pop() ?? '';
    for (const line of lines) console.log(tagged(line));
  });
  stream.on('end', () => {
    if (rest) console.log(tagged(rest));
  });
}

export function startHelper(voice: VoiceSettings, loc: HelperLocation, client: HelperClient): HelperHandle {
  const cmd = buildHelperCommand(voice, loc);
  const ready = (async (): Promise<HelperHealth | null> => {
    const existing = await client.health();
    if (existing) {
      console.log(`[voice] reusing helper on port ${voice.port}`);
      return existing;
    }
    return null;
  })();
  let child: ReturnType<typeof spawn> | null = null;
  let exited = false;
  const handle: HelperHandle = {
    stop() {
      if (child && !exited) child.kill();
    },
    ready: ready.then(async (existing) => {
      if (existing) return existing;
      if (!existsSync(cmd.command)) {
        console.log('[voice] voice helper is not installed (Settings > Downloads installs it)');
        return null;
      }
      try {
        child = spawn(cmd.command, cmd.args, { cwd: cmd.cwd, windowsHide: true, stdio: 'pipe' });
      } catch (err) {
        console.error('[voice] could not start the helper:', err);
        return null;
      }
      child.on('error', (err) => {
        exited = true;
        console.error('[voice] helper process error:', err.message);
      });
      child.on('exit', (code) => {
        exited = true;
        console.log(`[voice] helper exited (code ${code})`);
      });
      pipeLines(child.stdout);
      pipeLines(child.stderr);
      return waitForHealth(() => client.health(), { timeoutMs: 90000, intervalMs: 500, exited: () => exited });
    })
  };
  return handle;
}
