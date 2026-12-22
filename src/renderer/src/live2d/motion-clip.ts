/** A motion3.json as plain curves. */
export interface MotionClip {
  readonly durationSec: number;
  readonly ids: readonly string[];
  /** Curve value at a time (clamped to the clip); undefined when the clip has no such curve. */
  value(id: string, tSec: number): number | undefined;
}

const fail = (why: string): Error => new Error(`bad motion3.json: ${why}`);

// Kinds of pieces in "Segments", and how many numbers follow the kind.
const LINE = 0;
const BEZIER = 1;
const STEP = 2;
const INVERSE_STEP = 3;
const NUMBERS: Record<number, number> = { [LINE]: 2, [BEZIER]: 6, [STEP]: 2, [INVERSE_STEP]: 2 };

/** Knots with a piece between each two; c1 and c2 are the bezier's inner values. */
interface Curve {
  t: number[];
  v: number[];
  kind: number[];
  c1: number[];
  c2: number[];
}

function parseCurve(id: string, s: unknown): Curve {
  if (!Array.isArray(s) || s.length < 2 || !s.every((n) => Number.isFinite(n))) throw fail(`curve ${id}`);
  const n = s as number[];
  const curve: Curve = { t: [n[0]!], v: [n[1]!], kind: [], c1: [], c2: [] };
  for (let i = 2; i < n.length; ) {
    const kind = n[i]!;
    const size = NUMBERS[kind];
    if (size === undefined || i + size >= n.length) throw fail(`curve ${id}`);
    const bezier = kind === BEZIER;
    curve.kind.push(kind);
    curve.c1.push(bezier ? n[i + 2]! : 0);
    curve.c2.push(bezier ? n[i + 4]! : 0);
    curve.t.push(n[i + size - 1]!);
    curve.v.push(n[i + size]!);
    i += size + 1;
  }
  return curve;
}

function sample({ t, v, kind, c1, c2 }: Curve, at: number): number {
  const last = t.length - 1;
  if (at <= t[0]!) return v[0]!;
  if (at >= t[last]!) return v[last]!;
  let lo = 0; // t[lo] <= at < t[hi]
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t[mid]! <= at) lo = mid;
    else hi = mid;
  }
  const from = v[lo]!;
  const to = v[hi]!;
  const u = (at - t[lo]!) / (t[hi]! - t[lo]!);
  switch (kind[lo]) {
    case STEP:
      return from;
    case INVERSE_STEP:
      return u > 0 ? to : from;
    case BEZIER: {
      // The model's beziers are "restricted": their handles sit on the thirds, so time is linear in u.
      const w = 1 - u;
      return w * w * w * from + 3 * w * w * u * c1[lo]! + 3 * w * u * u * c2[lo]! + u * u * u * to;
    }
    default:
      return from + (to - from) * u;
  }
}

/** Throws Error('bad motion3.json: …') when the content is not a usable motion. */
export function parseMotion(json: unknown): MotionClip {
  const file = json as { Meta?: { Duration?: unknown }; Curves?: unknown } | null;
  const durationSec = file?.Meta?.Duration;
  if (typeof durationSec !== 'number' || !(durationSec > 0)) throw fail('no length');
  if (!Array.isArray(file?.Curves)) throw fail('no curves');
  const curves = new Map<string, Curve>();
  for (const c of file.Curves as { Target?: unknown; Id?: unknown; Segments?: unknown }[]) {
    if (c?.Target === 'Parameter' && typeof c.Id === 'string') curves.set(c.Id, parseCurve(c.Id, c.Segments));
  }
  return {
    durationSec,
    ids: [...curves.keys()],
    value(id, tSec) {
      const curve = curves.get(id);
      return curve && sample(curve, tSec);
    }
  };
}
