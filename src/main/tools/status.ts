import { execFile } from 'node:child_process';
import type { LoadSampler } from '../events/event-loop';
import type { ToolDef } from './registry';

export interface GpuInfo {
  gpuPercent: number;
  memUsedMiB: number;
  memTotalMiB: number;
}

/** First line of `--format=csv,noheader,nounits` output: "util, used, total". */
export function parseNvidiaSmi(csv: string): GpuInfo | null {
  const line = csv.split(/\r?\n/).find((l) => l.trim());
  if (!line) return null;
  const parts = line.split(',').map((p) => p.trim());
  if (parts.length !== 3 || !parts.every((p) => /^\d+(\.\d+)?$/.test(p))) return null;
  const [gpuPercent, memUsedMiB, memTotalMiB] = parts.map(Number);
  return { gpuPercent, memUsedMiB, memTotalMiB };
}

export function formatStatus(s: { cpu: number; freeRam: number; totalRamGiB: number; gpu: GpuInfo | null; uptimeS: number; now: Date }): string {
  const gib = (mib: number) => (mib / 1024).toFixed(1);
  const pct = (f: number) => Math.round(f * 100);
  const gpu = s.gpu ? `GPU ${Math.round(s.gpu.gpuPercent)}% with ${gib(s.gpu.memUsedMiB)} of ${gib(s.gpu.memTotalMiB)} GiB VRAM` : 'GPU unknown';
  const mins = Math.floor(s.uptimeS / 60);
  const hh = String(s.now.getHours()).padStart(2, '0');
  const mm = String(s.now.getMinutes()).padStart(2, '0');
  const ram = `RAM ${(s.totalRamGiB * (1 - s.freeRam)).toFixed(1)} of ${s.totalRamGiB.toFixed(1)} GiB used`;
  return `CPU ${pct(s.cpu)}%, ${ram}, ${gpu}, up ${Math.floor(mins / 60)} h ${mins % 60} min, time ${hh}:${mm}.`;
}

/** csv text from nvidia-smi, or null when the program is missing or fails. */
export function runNvidiaSmi(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      'nvidia-smi',
      ['--query-gpu=utilization.gpu,memory.used,memory.total', '--format=csv,noheader,nounits'],
      { timeout: 3000, windowsHide: true },
      (err, stdout) => resolve(err ? null : stdout),
    );
  });
}

export function systemStatusTool(deps: {
  load: LoadSampler;
  nvidiaSmi(): Promise<string | null>;
  uptimeS(): number;
  totalRamGiB(): number;
  wait?(ms: number): Promise<void>;
}): ToolDef {
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  return {
    name: 'system_status',
    description: 'Check the PC state: CPU, RAM, GPU, uptime and the time. (Russian: как там комп)',
    params: { properties: {}, required: [] },
    async run(_args, ctx) {
      // The first sample of a sampler always reports cpu 0, so take two and use the second.
      deps.load.sample();
      await wait(500);
      const { cpu, freeRam } = deps.load.sample();
      const raw = await deps.nvidiaSmi();
      const text = formatStatus({
        cpu,
        freeRam,
        totalRamGiB: deps.totalRamGiB(),
        gpu: raw ? parseNvidiaSmi(raw) : null,
        uptimeS: deps.uptimeS(),
        now: new Date(ctx.now()),
      });
      return { ok: true, text, followUp: true };
    },
  };
}
