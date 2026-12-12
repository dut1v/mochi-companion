import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared/settings';
import type { HelperHealth } from '../../shared/types';
import { buildHelperCommand, waitForHealth } from './helper-process';

const H: HelperHealth = {
  service: 'neko-helper',
  version: 1,
  tts: { ready: true, error: null },
  stt: { ready: true, device: 'cuda', model: 'medium', error: null }
};

describe('helper process', () => {
  it('builds the helper command (speech mode passes the Kokoro files)', () => {
    const cmd = buildHelperCommand({ ...DEFAULT_SETTINGS.voice, mode: 'speech', port: 8765, whisperModel: 'medium' }, 'C:\\app');
    expect(cmd.command).toBe('C:\\app\\helper\\.venv\\Scripts\\python.exe');
    expect(cmd.cwd).toBe('C:\\app\\helper');
    expect(cmd.args).toEqual([
      '-m', 'neko_helper', '--port', '8765',
      '--kokoro-model', 'C:\\app\\resources\\voice\\kokoro-v1.0.onnx',
      '--kokoro-voices', 'C:\\app\\resources\\voice\\voices-v1.0.bin',
      '--whisper-model', 'medium',
      '--whisper-dir', 'C:\\app\\resources\\whisper'
    ]);
  });
  it.each(['sounds', 'silent'] as const)('%s mode starts the helper without Kokoro', (mode) => {
    const { args } = buildHelperCommand({ ...DEFAULT_SETTINGS.voice, mode }, 'C:\\app');
    expect(args).not.toContain('--kokoro-model');
    expect(args).not.toContain('--kokoro-voices');
    expect(args).toContain('--whisper-model');
  });
  it('waitForHealth resolves when the helper answers', async () => {
    const answers = [null, null, H];
    let calls = 0;
    const res = await waitForHealth(async () => answers[calls++], {
      timeoutMs: 5000, intervalMs: 10, exited: () => false, sleep: async () => {}
    });
    expect(res).toBe(H);
    expect(calls).toBe(3);
  });
  it('waitForHealth gives up after the timeout', async () => {
    let t = 0;
    const res = await waitForHealth(async () => null, {
      timeoutMs: 2000, intervalMs: 500, exited: () => false,
      sleep: async (ms) => { t += ms; }, now: () => t
    });
    expect(res).toBeNull();
  });
  it('waitForHealth stops when the process exited', async () => {
    let calls = 0;
    let exited = false;
    const res = await waitForHealth(async () => { calls++; exited = true; return null; }, {
      timeoutMs: 5000, intervalMs: 10, exited: () => exited, sleep: async () => {}
    });
    expect(res).toBeNull();
    expect(calls).toBe(1);
  });
});
