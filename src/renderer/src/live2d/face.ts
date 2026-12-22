import type { Emotion } from '../../../shared/types';

/** Parameter values a face sets. */
export type FacePreset = Readonly<Record<string, number>>;

/** Which of the model's faces shows an emotion; null = the plain face. */
export const FACE_OF: Record<Emotion, string | null> = {
  neutral: null,
  happy: 'happy',
  annoyed: 'angry',
  embarrassed: 'embarrassed',
  sad: 'sad',
  surprised: 'surprise',
  sleepy: 'gentle'
};

/** Exponential rate (1/s) of the change between faces, the same as the 3D body's. */
export const FACE_RATE_PER_S = 5;

/** Only "Overwrite" expressions are supported: every one of ours is. Throws Error('bad exp3.json: …'). */
export function parseExpression(json: unknown): FacePreset {
  const parameters = (json as { Parameters?: unknown } | null)?.Parameters;
  if (!Array.isArray(parameters)) throw new Error('bad exp3.json: no parameters');
  const preset: Record<string, number> = {};
  for (const p of parameters as { Id?: unknown; Value?: unknown; Blend?: unknown }[]) {
    if (typeof p?.Id !== 'string' || !Number.isFinite(p.Value) || p.Blend !== 'Overwrite') {
      throw new Error(`bad exp3.json: ${String(p?.Id)}`);
    }
    preset[p.Id] = p.Value as number;
  }
  return preset;
}

/** Fades between faces. */
export class FaceMixer {
  private readonly weights = new Map<string, number>();

  constructor(private readonly presets: Readonly<Record<string, FacePreset>>) {
    for (const name of Object.keys(presets)) this.weights.set(name, 0);
  }

  update(face: string | null, dtSec: number): void {
    const k = 1 - Math.exp(-FACE_RATE_PER_S * dtSec);
    for (const [name, w] of this.weights) this.weights.set(name, w + ((name === face ? 1 : 0) - w) * k);
  }

  /** value -> value + sum(weight * (target - value)) for every parameter a face sets. */
  apply(values: Map<string, number>): void {
    const added = new Map<string, number>();
    for (const [name, w] of this.weights) {
      if (w < 0.001) continue;
      for (const [id, target] of Object.entries(this.presets[name]!)) {
        const base = values.get(id);
        if (base !== undefined) added.set(id, (added.get(id) ?? 0) + w * (target - base));
      }
    }
    for (const [id, d] of added) values.set(id, values.get(id)! + d);
  }
}
