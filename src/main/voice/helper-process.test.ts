import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared/settings';
import type { HelperHealth } from '../../shared/types';
import { buildHelperCommand, findHelper, findWhisperModels, waitForHealth, type HelperLocation } from './helper-process';
import { resolveAppPaths, voiceReadyMarker, whisperReadyMarker } from '../app-paths';

const H: HelperHealth = {
  service: 'neko-helper',
  version: 1,
  tts: { ready: true, error: null },
  stt: { ready: true, device: 'cuda', model: 'medium', error: null }
};

describe('helper process', () => {
  const LOC: HelperLocation = {
    python: 'C:\\L\\Mochi\\voice\\Scripts\\python.exe',
    cwd: 'C:\\M\\resources\\helper',
    whisperDir: 'C:\\L\\Mochi\\whisper',
    kokoroDir: 'C:\\M\\resources\\resources\\voice'
  };
  it('builds the helper command from the location (speech mode passes the Kokoro files)', () => {
    const cmd = buildHelperCommand({ ...DEFAULT_SETTINGS.voice, mode: 'speech', port: 8765, whisperModel: 'medium' }, LOC);
    expect(cmd.command).toBe(LOC.python);
    expect(cmd.cwd).toBe(LOC.cwd);
    expect(cmd.args).toEqual([
      '-m', 'neko_helper', '--port', '8765',
      '--kokoro-model', 'C:\\M\\resources\\resources\\voice\\kokoro-v1.0.onnx',
      '--kokoro-voices', 'C:\\M\\resources\\resources\\voice\\voices-v1.0.bin',
      '--whisper-model', 'medium',
      '--whisper-dir', LOC.whisperDir
    ]);
  });
  it.each(['sounds', 'silent'] as const)('%s mode starts the helper without Kokoro', (mode) => {
    const { args } = buildHelperCommand({ ...DEFAULT_SETTINGS.voice, mode }, LOC);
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

describe('findHelper', () => {
  const dev = resolveAppPaths({ packaged: false, appPath: 'C:\\proj', resourcesPath: 'C:\\e\\resources', appData: 'C:\\A', localAppData: 'C:\\L' });
  const packaged = resolveAppPaths({ packaged: true, appPath: 'C:\\M\\resources\\app.asar', resourcesPath: 'C:\\M\\resources', appData: 'C:\\A', localAppData: 'C:\\L' });
  const DL_PY = 'C:\\L\\Mochi\\voice\\Scripts\\python.exe';
  const DEV_PY = 'C:\\proj\\helper\\.venv\\Scripts\\python.exe';
  const DL_READY = voiceReadyMarker('C:\\L\\Mochi');
  const DL_SMALL = whisperReadyMarker('C:\\L\\Mochi', 'small');
  const has = (...files: string[]) => (p: string) => files.includes(p);

  it('downloaded env wins over the dev venv', () => {
    const loc = findHelper(dev, has(DL_PY, DL_READY, DEV_PY));
    expect(loc?.python).toBe(DL_PY);
    expect(loc?.cwd).toBe('C:\\proj\\helper');
  });
  it('packaged never uses the project venv', () => {
    const appRootVenv = 'C:\\M\\resources\\app.asar\\helper\\.venv\\Scripts\\python.exe';
    expect(findHelper(packaged, has(appRootVenv))).toBeNull();
  });
  it('packaged: helper sources and Kokoro under resources, the rest under downloads', () => {
    const loc = findHelper(packaged, has(DL_PY, DL_READY, DL_SMALL));
    expect(loc).toEqual({
      python: DL_PY,
      cwd: 'C:\\M\\resources\\helper',
      whisperDir: 'C:\\L\\Mochi\\whisper',
      kokoroDir: 'C:\\M\\resources\\resources\\voice'
    });
  });
  it('packaged without downloaded Whisper still points at the downloads folder', () => {
    expect(findHelper(packaged, has(DL_PY, DL_READY))?.whisperDir).toBe('C:\\L\\Mochi\\whisper');
  });
  it('dev falls back to helper\\.venv and resources\\whisper', () => {
    const loc = findHelper(dev, has(DEV_PY));
    expect(loc?.python).toBe(DEV_PY);
    expect(loc?.whisperDir).toBe('C:\\proj\\resources\\whisper');
  });
  it('whisper dir: downloaded models win (small or medium)', () => {
    expect(findHelper(dev, has(DEV_PY, DL_SMALL))?.whisperDir).toBe('C:\\L\\Mochi\\whisper');
    const medium = whisperReadyMarker('C:\\L\\Mochi', 'medium');
    expect(findHelper(dev, has(DEV_PY, medium))?.whisperDir).toBe('C:\\L\\Mochi\\whisper');
  });
  it('a half-installed download (no ready marker) does not count', () => {
    expect(findHelper(packaged, has(DL_PY))).toBeNull();
    expect(findHelper(dev, has(DL_PY, DEV_PY))?.python).toBe(DEV_PY);
    const halfWhisper = 'C:\\L\\Mochi\\whisper\\models--Systran--faster-whisper-small';
    expect(findHelper(dev, has(DEV_PY, halfWhisper))?.whisperDir).toBe('C:\\proj\\resources\\whisper');
  });
  it('no python anywhere: not installed', () => {
    expect(findHelper(dev, has())).toBeNull();
  });
});

describe('findWhisperModels', () => {
  const dev = resolveAppPaths({ packaged: false, appPath: 'C:\\proj', resourcesPath: 'C:\\e\\resources', appData: 'C:\\A', localAppData: 'C:\\L' });
  const packaged = resolveAppPaths({ packaged: true, appPath: 'C:\\M\\resources\\app.asar', resourcesPath: 'C:\\M\\resources', appData: 'C:\\A', localAppData: 'C:\\L' });
  const has = (...files: string[]) => (p: string) => files.includes(p);
  const DEV_SMALL = 'C:\\proj\\resources\\whisper\\models--Systran--faster-whisper-small';

  it('downloaded sizes count by their ready marker only', () => {
    const half = 'C:\\L\\Mochi\\whisper\\models--Systran--faster-whisper-medium';
    expect(findWhisperModels(packaged, has(whisperReadyMarker('C:\\L\\Mochi', 'small'), half))).toEqual(['small']);
  });
  it('the dev copy also counts the models setup-voice.ps1 put in the project', () => {
    expect(findWhisperModels(dev, has(DEV_SMALL))).toEqual(['small']);
  });
  it('the installed program never looks in its own folder', () => {
    const inApp = 'C:\\M\\resources\\app.asar\\resources\\whisper\\models--Systran--faster-whisper-small';
    expect(findWhisperModels(packaged, has(inApp))).toEqual([]);
  });
});
