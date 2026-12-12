import type { PcEvent } from './types';

export const LOAD_HOLD_MS = 60_000;
export const CPU_HIGH = 0.9;
export const CPU_REARM = 0.8;
export const RAM_FREE_LOW = 0.1;
export const RAM_FREE_REARM = 0.15;

export interface CpuTimes {
  user: number;
  nice: number;
  sys: number;
  idle: number;
  irq: number;
}

const total = (c: CpuTimes): number => c.user + c.nice + c.sys + c.idle + c.irq;

/** Busy fraction between two os.cpus() snapshots: 1 - idle delta / total delta. */
export function cpuBusy(prev: readonly CpuTimes[], next: readonly CpuTimes[]): number {
  let idle = 0;
  let all = 0;
  const n = Math.min(prev.length, next.length);
  for (let i = 0; i < n; i++) {
    idle += next[i].idle - prev[i].idle;
    all += total(next[i]) - total(prev[i]);
  }
  return all > 0 ? 1 - idle / all : 0;
}

/** Fires once per sustained overload; re-arms only after a real recovery. */
class Gate {
  private since: number | null = null;
  private armed = true;

  constructor(
    private readonly isHigh: (v: number) => boolean,
    private readonly isRecovered: (v: number) => boolean,
  ) {}

  update(v: number, now: number): boolean {
    if (this.isRecovered(v)) this.armed = true;
    if (!this.isHigh(v)) {
      this.since = null;
      return false;
    }
    if (this.since === null) this.since = now;
    if (this.armed && now - this.since >= LOAD_HOLD_MS) {
      this.armed = false;
      return true;
    }
    return false;
  }
}

export class LoadTracker {
  private readonly cpu = new Gate(
    (v) => v >= CPU_HIGH,
    (v) => v < CPU_REARM,
  );
  private readonly ram = new Gate(
    (v) => v < RAM_FREE_LOW,
    (v) => v > RAM_FREE_REARM,
  );

  update(s: { cpu: number; freeRam: number }, now: number): PcEvent[] {
    const events: PcEvent[] = [];
    if (this.cpu.update(s.cpu, now)) events.push({ kind: 'high-load', what: 'cpu' });
    if (this.ram.update(s.freeRam, now)) events.push({ kind: 'high-load', what: 'ram' });
    return events;
  }
}
