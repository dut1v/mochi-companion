import { describe, expect, it, vi } from 'vitest';
import { NVIDIA_QUERY_ARGS, parseGpuQuery, probeHardware } from './hardware';

describe('parseGpuQuery', () => {
  it('reads one card', () => {
    expect(parseGpuQuery('NVIDIA GeForce RTX 3060, 12288\r\n')).toEqual({ kind: 'nvidia', name: 'NVIDIA GeForce RTX 3060', vramMiB: 12288 });
  });
  it('several cards: the one with the most memory', () => {
    expect(parseGpuQuery('A, 4096\nB, 8192\n')).toEqual({ kind: 'nvidia', name: 'B', vramMiB: 8192 });
  });
  it('nothing it can read is unknown', () => {
    expect(parseGpuQuery('garbage')).toEqual({ kind: 'unknown' });
    expect(parseGpuQuery('')).toEqual({ kind: 'unknown' });
    expect(parseGpuQuery('Card, [N/A]')).toEqual({ kind: 'unknown' });
  });
});

describe('probeHardware', () => {
  const deps = (nvidia: { found: boolean; stdout: string | null }) => ({
    nvidiaSmi: vi.fn(async () => nvidia),
    totalMemBytes: () => 16 * 1024 ** 3,
    freeDisk: vi.fn((_dir: string) => 50 * 1024 ** 3),
    downloadsDir: 'C:\\L\\Mochi'
  });

  it('asks nvidia-smi for name and memory', async () => {
    const d = deps({ found: true, stdout: 'RTX, 8192\n' });
    const hw = await probeHardware(d);
    expect(d.nvidiaSmi).toHaveBeenCalledWith(NVIDIA_QUERY_ARGS);
    expect(NVIDIA_QUERY_ARGS).toEqual(['--query-gpu=name,memory.total', '--format=csv,noheader,nounits']);
    expect(hw.gpu).toEqual({ kind: 'nvidia', name: 'RTX', vramMiB: 8192 });
  });
  it('no nvidia-smi → none; nvidia-smi that fails → unknown', async () => {
    expect((await probeHardware(deps({ found: false, stdout: null }))).gpu).toEqual({ kind: 'none' });
    expect((await probeHardware(deps({ found: true, stdout: null }))).gpu).toEqual({ kind: 'unknown' });
  });
  it('ram and disk', async () => {
    const d = deps({ found: false, stdout: null });
    const hw = await probeHardware(d);
    expect(hw.ramMiB).toBe(16384);
    expect(hw.freeDiskBytes).toBe(50 * 1024 ** 3);
    expect(d.freeDisk).toHaveBeenCalledWith('C:\\L\\Mochi');
  });
  it('a throwing nvidia-smi call is unknown, not a crash', async () => {
    const d = { ...deps({ found: true, stdout: null }), nvidiaSmi: async () => Promise.reject(new Error('boom')) };
    expect((await probeHardware(d)).gpu).toEqual({ kind: 'unknown' });
  });
});
