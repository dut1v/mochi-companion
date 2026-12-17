import { describe, expect, it } from 'vitest';
import {
  createParts,
  OLLAMA_SETUP_URL,
  ollamaInstallerArgs,
  UV_VERSION,
  UV_ZIP_SHA256,
  UV_ZIP_URL,
  uvEnv,
  uvPipArgs,
  uvVenvArgs,
  whisperDownloadCode,
  type PartDeps,
  type Progress
} from './parts';
import { voiceReadyMarker, whisperReadyMarker } from '../app-paths';

const D = 'C:\\Users\\u\\AppData\\Local\\Mochi';
const HELPER = 'C:\\Program Files\\Mochi\\resources\\helper';

function fake(over: Partial<PartDeps> = {}) {
  const calls: string[] = [];
  const written: string[] = [];
  let exe: string | null = null;
  const deps: PartDeps = {
    download: async (o) => {
      calls.push(`download ${o.url}${o.sha256 ? ' sha' : ''}`);
      o.onProgress?.(10, 20);
    },
    run: async (cmd, args) => {
      calls.push(`run ${cmd} ${args.join(' ')}`);
      if (cmd.endsWith('OllamaSetup.exe')) exe = 'C:\\o\\ollama.exe';
      return { code: 0, tail: '' };
    },
    pull: async (model, onProgress) => {
      calls.push(`pull ${model}`);
      onProgress(5, 10);
    },
    findOllamaExe: () => exe,
    startOllama: (e) => calls.push(`start ${e}`),
    ping: async () => {
      calls.push('ping');
      return true;
    },
    dirSize: () => 0,
    exists: () => false,
    remove: (p) => calls.push(`remove ${p}`),
    mkdir: (p) => calls.push(`mkdir ${p}`),
    writeFile: (p) => written.push(p),
    sleep: async () => {},
    ...over
  };
  return { deps, calls, written };
}
const noop = (_p: Progress) => {};
const signal = () => new AbortController().signal;

describe('builders', () => {
  it('Ollama installer runs silently', () => {
    expect(OLLAMA_SETUP_URL).toBe('https://ollama.com/download/OllamaSetup.exe');
    expect(ollamaInstallerArgs()).toEqual(['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART']);
  });
  it('uv is pinned with its checksum', () => {
    expect(UV_ZIP_URL).toBe(`https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/uv-x86_64-pc-windows-msvc.zip`);
    expect(UV_ZIP_SHA256).toMatch(/^[0-9a-f]{64}$/);
  });
  it('uv keeps Python and its cache in the downloads folder', () => {
    expect(uvEnv(D)).toEqual({
      UV_PYTHON_INSTALL_DIR: `${D}\\python`,
      UV_CACHE_DIR: `${D}\\uv-cache`,
      UV_PYTHON_PREFERENCE: 'only-managed'
    });
    expect(uvVenvArgs(D)).toEqual(['venv', '--allow-existing', '--python', '3.12', `${D}\\voice`]);
  });
  it('pip args: a path with spaces stays one element, NVIDIA file only when asked', () => {
    const py = `${D}\\voice\\Scripts\\python.exe`;
    expect(uvPipArgs(D, HELPER, false)).toEqual(['pip', 'install', '--python', py, '-r', `${HELPER}\\requirements.txt`]);
    expect(uvPipArgs(D, HELPER, true)).toEqual([
      'pip', 'install', '--python', py, '-r', `${HELPER}\\requirements.txt`, '-r', `${HELPER}\\requirements-cuda.txt`
    ]);
  });
  it('whisper download code takes the folder from its first argument', () => {
    expect(whisperDownloadCode('small')).toBe(
      `import sys; from faster_whisper import download_model; download_model('small', cache_dir=sys.argv[1])`
    );
  });
});

describe('installOllama', () => {
  it('download → silent setup → find → start → ping → remove the installer', async () => {
    const { deps, calls } = fake();
    await createParts(deps, { downloadsDir: D, helperDir: HELPER }).installOllama(noop, signal());
    const setup = `${D}\\tmp\\OllamaSetup.exe`;
    expect(calls).toEqual([
      `download ${OLLAMA_SETUP_URL}`,
      `run ${setup} /VERYSILENT /SUPPRESSMSGBOXES /NORESTART`,
      'start C:\\o\\ollama.exe',
      'ping',
      `remove ${setup}`
    ]);
  });
  it('a failing setup reports its exit code (UAC refused)', async () => {
    const { deps } = fake({ run: async () => ({ code: 1, tail: '' }) });
    await expect(createParts(deps, { downloadsDir: D, helperDir: HELPER }).installOllama(noop, signal())).rejects.toThrow(
      'Ollama setup failed (code 1)'
    );
  });
  it('an Ollama that never appears is an error, not a hang', async () => {
    const { deps } = fake({ findOllamaExe: () => null });
    await expect(createParts(deps, { downloadsDir: D, helperDir: HELPER }).installOllama(noop, signal())).rejects.toThrow(
      'did not appear'
    );
  });
});

describe('pullModel', () => {
  it('passes Ollama progress through', async () => {
    const { deps, calls } = fake();
    const seen: Progress[] = [];
    await createParts(deps, { downloadsDir: D, helperDir: HELPER }).pullModel('m:1b', (p) => seen.push(p), signal());
    expect(calls).toEqual(['ping', 'pull m:1b']);
    expect(seen.at(-1)).toEqual({ done: 5, total: 10, phase: 'downloading' });
  });
  it('starts an installed Ollama first when it does not answer', async () => {
    let up = false;
    const { deps, calls } = fake({
      findOllamaExe: () => 'C:\\o\\ollama.exe',
      startOllama: (e) => {
        calls.push(`start ${e}`);
        up = true;
      },
      ping: async () => {
        calls.push('ping');
        return up;
      }
    });
    await createParts(deps, { downloadsDir: D, helperDir: HELPER }).pullModel('m:1b', noop, signal());
    expect(calls).toEqual(['ping', 'start C:\\o\\ollama.exe', 'ping', 'pull m:1b']);
  });
  it('Ollama that never answers fails the step before any pull', async () => {
    const { deps, calls } = fake({ findOllamaExe: () => 'C:\\o\\ollama.exe', ping: async () => false });
    await expect(createParts(deps, { downloadsDir: D, helperDir: HELPER }).pullModel('m:1b', noop, signal())).rejects.toThrow('Ollama did not start');
    expect(calls.some((c) => c.startsWith('pull'))).toBe(false);
  });
});

describe('installVoice', () => {
  it('fetches uv with its checksum, unpacks it, makes the env, installs, then marks it ready', async () => {
    const { deps, calls, written } = fake();
    await createParts(deps, { downloadsDir: D, helperDir: HELPER }).installVoice(false, noop, signal());
    const uv = `${D}\\uv\\uv.exe`;
    expect(calls).toEqual([
      `download ${UV_ZIP_URL} sha`,
      `mkdir ${D}\\uv`,
      `run tar.exe -xf ${D}\\tmp\\uv.zip -C ${D}\\uv`,
      `remove ${D}\\tmp\\uv.zip`,
      `run ${uv} ${uvVenvArgs(D).join(' ')}`,
      `run ${uv} ${uvPipArgs(D, HELPER, false).join(' ')}`
    ]);
    expect(calls.join('\n')).not.toContain('requirements-cuda.txt');
    expect(written).toEqual([voiceReadyMarker(D)]);
  });
  it('NVIDIA PCs get the CUDA packages', async () => {
    const { deps, calls } = fake();
    await createParts(deps, { downloadsDir: D, helperDir: HELPER }).installVoice(true, noop, signal());
    expect(calls.join('\n')).toContain('requirements-cuda.txt');
  });
  it('an already unpacked uv is not fetched again', async () => {
    const { deps, calls } = fake({ exists: (p) => p === `${D}\\uv\\uv.exe` });
    await createParts(deps, { downloadsDir: D, helperDir: HELPER }).installVoice(false, noop, signal());
    expect(calls.some((c) => c.startsWith('download'))).toBe(false);
  });
  it('a pip failure carries the end of its output and leaves the env unmarked', async () => {
    const { deps, written } = fake({
      run: async (_cmd, args) => (args[0] === 'pip' ? { code: 2, tail: 'No matching distribution' } : { code: 0, tail: '' })
    });
    await expect(createParts(deps, { downloadsDir: D, helperDir: HELPER }).installVoice(false, noop, signal())).rejects.toThrow(
      'No matching distribution'
    );
    expect(written).toEqual([]);
  });
});

describe('downloadWhisper', () => {
  it('runs the voice env Python with the download code, then marks that size ready', async () => {
    const { deps, calls, written } = fake();
    await createParts(deps, { downloadsDir: D, helperDir: HELPER }).downloadWhisper('small', noop, signal());
    expect(calls).toEqual([`run ${D}\\voice\\Scripts\\python.exe -c ${whisperDownloadCode('small')} ${D}\\whisper`]);
    expect(written).toEqual([whisperReadyMarker(D, 'small')]);
  });
  it("a folder with an apostrophe goes as an argument, never inside the Python code", async () => {
    const odd = "C:\\Users\\O'Neil\\AppData\\Local\\Mochi";
    const args: string[][] = [];
    const { deps } = fake({ run: async (_cmd, a) => (args.push(a), { code: 0, tail: '' }) });
    await createParts(deps, { downloadsDir: odd, helperDir: HELPER }).downloadWhisper('small', noop, signal());
    expect(args[0]![1]).not.toContain("O'Neil");
    expect(args[0]![2]).toBe(`${odd}\\whisper`);
  });
  it('a failure is an error and no marker', async () => {
    const { deps, written } = fake({ run: async () => ({ code: 1, tail: 'HTTP 503' }) });
    await expect(createParts(deps, { downloadsDir: D, helperDir: HELPER }).downloadWhisper('medium', noop, signal())).rejects.toThrow(
      'HTTP 503'
    );
    expect(written).toEqual([]);
  });
});
