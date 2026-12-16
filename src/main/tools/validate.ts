export type ParamSpec =
  | { type: 'string'; description: string; minLength?: number; maxLength?: number; enum?: readonly string[] }
  | { type: 'integer'; description: string; minimum?: number; maximum?: number };

export interface ParamsSpec {
  properties: Record<string, ParamSpec>;
  required: readonly string[];
}

/** The JSON schema that goes to the model; validateArgs checks against the same spec. */
export function toJsonSchema(spec: ParamsSpec): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  for (const [name, p] of Object.entries(spec.properties)) {
    properties[name] = { ...p, ...('enum' in p && p.enum ? { enum: [...p.enum] } : {}) };
  }
  return { type: 'object', required: [...spec.required], properties };
}

type Checked = { ok: true; value: string | number } | { ok: false; error: string };

function checkString(name: string, p: Extract<ParamSpec, { type: 'string' }>, raw: unknown): Checked {
  if (typeof raw !== 'string') return { ok: false, error: `${name} must be a string` };
  const v = raw.trim();
  if (p.minLength !== undefined && v.length < p.minLength) return { ok: false, error: `${name} is too short (min ${p.minLength})` };
  if (p.maxLength !== undefined && v.length > p.maxLength) return { ok: false, error: `${name} is too long (max ${p.maxLength})` };
  if (p.enum && !p.enum.includes(v)) return { ok: false, error: `${name} must be one of ${p.enum.join(', ')}` };
  return { ok: true, value: v };
}

function checkInteger(name: string, p: Extract<ParamSpec, { type: 'integer' }>, raw: unknown): Checked {
  let n: number;
  if (typeof raw === 'number') n = raw;
  else if (typeof raw === 'string' && /^\s*-?\d+\s*$/.test(raw)) n = Number(raw);
  else return { ok: false, error: `${name} must be an integer` };
  if (!Number.isInteger(n)) return { ok: false, error: `${name} must be an integer` };
  if (p.minimum !== undefined && n < p.minimum) return { ok: false, error: `${name} must be at least ${p.minimum}` };
  if (p.maximum !== undefined && n > p.maximum) return { ok: false, error: `${name} must be at most ${p.maximum}` };
  return { ok: true, value: n };
}

export function validateArgs(
  spec: ParamsSpec,
  raw: Record<string, unknown>,
): { ok: true; args: Record<string, string | number> } | { ok: false; error: string } {
  for (const name of spec.required) {
    if (raw[name] === undefined || raw[name] === null) return { ok: false, error: `missing ${name}` };
  }
  const args: Record<string, string | number> = {};
  for (const [name, p] of Object.entries(spec.properties)) {
    const v = raw[name];
    if (v === undefined || v === null) continue;
    const r = p.type === 'string' ? checkString(name, p, v) : checkInteger(name, p, v);
    if (!r.ok) return r;
    args[name] = r.value;
  }
  return { ok: true, args };
}
