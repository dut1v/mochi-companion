import type { Gpu, Hardware } from '../../shared/setup-types';

export type { Gpu, Hardware };

export const NVIDIA_QUERY_ARGS = ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'];

/** nvidia-smi's "name, MiB" lines; several cards → the one with the most memory; nothing readable → unknown. */
export function parseGpuQuery(stdout: string): Gpu {
  let best: Gpu = { kind: 'unknown' };
  for (const line of stdout.split(/\r?\n/)) {
    const comma = line.lastIndexOf(',');
    if (comma < 0) continue;
    const name = line.slice(0, comma).trim();
    const vram = Number(line.slice(comma + 1).trim());
    if (!name || !Number.isFinite(vram) || vram <= 0) continue;
    if (best.kind !== 'nvidia' || vram > best.vramMiB) best = { kind: 'nvidia', name, vramMiB: vram };
  }
  return best;
}

export async function probeHardware(deps: {
  /** found=false: there is no nvidia-smi (ENOENT); stdout null: it ran but failed. */
  nvidiaSmi(args: string[]): Promise<{ found: boolean; stdout: string | null }>;
  totalMemBytes(): number;
  freeDisk(dir: string): number | null;
  downloadsDir: string;
}): Promise<Hardware> {
  let gpu: Gpu;
  try {
    const r = await deps.nvidiaSmi(NVIDIA_QUERY_ARGS);
    gpu = !r.found ? { kind: 'none' } : r.stdout === null ? { kind: 'unknown' } : parseGpuQuery(r.stdout);
  } catch {
    gpu = { kind: 'unknown' };
  }
  return {
    gpu,
    ramMiB: Math.round(deps.totalMemBytes() / 1024 ** 2),
    freeDiskBytes: deps.freeDisk(deps.downloadsDir)
  };
}
