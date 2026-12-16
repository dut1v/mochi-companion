import { describe, expect, it, vi } from 'vitest';
import { formatStatus, parseNvidiaSmi, systemStatusTool } from './status';

const ctx = { signal: new AbortController().signal, now: () => 0 };
const GPU = { gpuPercent: 12, memUsedMiB: 6553.6, memTotalMiB: 12288 };

describe('parseNvidiaSmi', () => {
  it('parses a csv line', () => {
    expect(parseNvidiaSmi('12, 6553, 12288\n')).toEqual({ gpuPercent: 12, memUsedMiB: 6553, memTotalMiB: 12288 });
  });
  it('rejects empty and garbage', () => {
    expect(parseNvidiaSmi('')).toBeNull();
    expect(parseNvidiaSmi('N/A, N/A, N/A')).toBeNull();
    expect(parseNvidiaSmi('12, 6553')).toBeNull();
  });
  it('takes the first GPU', () => {
    expect(parseNvidiaSmi('5, 100, 200\n7, 300, 400\n')).toEqual({ gpuPercent: 5, memUsedMiB: 100, memTotalMiB: 200 });
  });
});

describe('formatStatus', () => {
  it('formats the status line', () => {
    const s = formatStatus({ cpu: 0.37, freeRam: 1 - 9.1 / 15.9, totalRamGiB: 15.9, gpu: GPU, uptimeS: 3 * 3600 + 12 * 60 + 30, now: new Date(2026, 11, 12, 18, 5) });
    expect(s).toBe('CPU 37%, RAM 9.1 of 15.9 GiB used, GPU 12% with 6.4 of 12.0 GiB VRAM, up 3 h 12 min, time 18:05.');
  });
  it('says GPU unknown, handles short and long uptimes', () => {
    const s = formatStatus({ cpu: 0, freeRam: 0.5, totalRamGiB: 16, gpu: null, uptimeS: 5 * 60, now: new Date(2026, 0, 1, 9, 7) });
    expect(s).toBe('CPU 0%, RAM 8.0 of 16.0 GiB used, GPU unknown, up 0 h 5 min, time 09:07.');
    expect(formatStatus({ cpu: 0, freeRam: 0.5, totalRamGiB: 16, gpu: null, uptimeS: 30 * 3600, now: new Date(2026, 0, 1) })).toContain('up 30 h 0 min');
  });
});

describe('system_status', () => {
  it('reports the second cpu sample', async () => {
    const sample = vi.fn().mockReturnValueOnce({ cpu: 0, freeRam: 1 }).mockReturnValueOnce({ cpu: 0.37, freeRam: 0.5 });
    const wait = vi.fn(async () => {});
    const tool = systemStatusTool({ load: { sample }, nvidiaSmi: async () => '12, 6144, 12288', uptimeS: () => 3600, totalRamGiB: () => 16, wait });
    const r = await tool.run({}, ctx);
    expect(wait).toHaveBeenCalledWith(500);
    expect(sample).toHaveBeenCalledTimes(2);
    expect(r.ok).toBe(true);
    expect(r.followUp).toBe(true);
    expect(r.text).toMatch(/^CPU 37%, RAM 8\.0 of 16\.0 GiB used, GPU 12% with 6\.0 of 12\.0 GiB VRAM, up 1 h 0 min, time \d\d:\d\d\.$/);
  });
  it('survives a missing nvidia-smi', async () => {
    const tool = systemStatusTool({ load: { sample: () => ({ cpu: 0.1, freeRam: 0.5 }) }, nvidiaSmi: async () => null, uptimeS: () => 60, totalRamGiB: () => 16, wait: async () => {} });
    expect((await tool.run({}, ctx)).text).toContain('GPU unknown');
  });
});
