import type { ToolCall, ToolSchema } from '../../shared/types';
import { toJsonSchema, validateArgs, type ParamsSpec } from './validate';

export interface ToolResult {
  ok: boolean;
  text: string;
  image?: string;
  followUp: boolean;
}
export interface ToolContext {
  signal: AbortSignal;
  now(): number;
}
export interface ToolDef {
  name: string;
  description: string;
  params: ParamsSpec;
  timeoutMs?: number;
  run(args: Record<string, string | number>, ctx: ToolContext): Promise<ToolResult>;
}

export const TOOL_TIMEOUT_MS = 10_000;

export class ToolRegistry {
  private readonly byName = new Map<string, ToolDef>();

  constructor(
    defs: readonly ToolDef[],
    private readonly log: (line: string) => void,
  ) {
    for (const d of defs) this.byName.set(d.name, d);
  }

  schemas(): ToolSchema[] {
    return [...this.byName.values()].map((d) => ({ name: d.name, description: d.description, parameters: toJsonSchema(d.params) }));
  }

  /** Never throws: every failure becomes a result the model can read. */
  async call(call: ToolCall, ctx: ToolContext): Promise<ToolResult> {
    const def = this.byName.get(call.name);
    if (!def) return this.done('(unknown)', { ok: false, text: `Unknown tool ${call.name}.`, followUp: true });
    const v = validateArgs(def.params, call.args ?? {});
    if (!v.ok) return this.done(def.name, { ok: false, text: `Bad arguments: ${v.error}`, followUp: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const running = def.run(v.args, ctx);
      running.catch(() => {}); // a late rejection after the timeout must not go unhandled
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timed out')), def.timeoutMs ?? TOOL_TIMEOUT_MS);
      });
      return this.done(def.name, await Promise.race([running, timeout]));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return this.done(def.name, { ok: false, text: `${def.name} failed: ${msg}`, followUp: true });
    } finally {
      clearTimeout(timer);
    }
  }

  private done(name: string, r: ToolResult): ToolResult {
    this.log(`[tool] ${name} → ${r.ok ? 'ok' : 'error'}`);
    return r;
  }
}
