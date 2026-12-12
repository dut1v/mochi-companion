import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { HelperHealth, VoiceSettings } from '../../shared/types';
import type { HelperClient } from './helper-client';

export interface HelperCommand {
  command: string;
  args: string[];
  cwd: string;
}

export function buildHelperCommand(voice: VoiceSettings, root: string): HelperCommand {
  return {
    command: join(root, 'helper', '.venv', 'Scripts', 'python.exe'),
    cwd: join(root, 'helper'),
    args: [
      '-m', 'neko_helper', '--port', String(voice.port),
      ...(voice.mode === 'speech'
        ? [
            '--kokoro-model', join(root, 'resources', 'voice', 'kokoro-v1.0.onnx'),
            '--kokoro-voices', join(root, 'resources', 'voice', 'voices-v1.0.bin')
          ]
        : []),
      '--whisper-model', voice.whisperModel,
      '--whisper-dir', join(root, 'resources', 'whisper')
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

export function startHelper(voice: VoiceSettings, root: string, client: HelperClient): HelperHandle {
  const cmd = buildHelperCommand(voice, root);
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
        console.log('[voice] helper not installed: run  powershell -ExecutionPolicy Bypass -File scripts\\setup-voice.ps1');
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
