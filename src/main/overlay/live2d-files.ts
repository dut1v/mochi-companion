import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BodyFilesResult } from '../../shared/types';

/** Where her model lives, under contentRoot. Never in git. */
export const LIVE2D_DIR = 'models/live2d/mochi';
export const LIVE2D_MODEL = 'Mochi.model3.json';
/** Live2D's own code next to the page (scripts/setup-cubism.ts puts it there). Never in git. */
export const LIVE2D_RUNTIME = ['cubism/live2dcubismcore.min.js', 'cubism/framework.js'] as const;

/** Every "File" the model names, plus its moc, textures and physics. DisplayInfo is only for the editor. */
export function namedFiles(modelText: string): unknown[] {
  const model: unknown = JSON.parse(modelText.replace(/^\uFEFF/, ''));
  const refs = (model as { FileReferences?: Record<string, unknown> } | null)?.FileReferences;
  if (typeof refs !== 'object' || refs === null) throw new Error('no FileReferences');
  const files = (list: unknown): unknown[] =>
    Array.isArray(list) ? list.map((x) => (x as { File?: unknown } | null)?.File) : [];
  return [
    refs.Moc,
    ...(Array.isArray(refs.Textures) ? (refs.Textures as unknown[]) : []),
    ...(refs.Physics === undefined ? [] : [refs.Physics]),
    ...files(refs.Expressions),
    ...Object.values((refs.Motions ?? {}) as Record<string, unknown>).flatMap(files)
  ];
}

function staysInside(name: unknown): name is string {
  return typeof name === 'string' && !/^[\\/]|:/.test(name) && !name.split(/[\\/]/).some((part) => part === '..' || part === '');
}

/** The model file and everything it refers to except DisplayInfo, keyed by path inside the model folder. */
export function readLive2dFiles(contentRoot: string): BodyFilesResult {
  const files: Record<string, Uint8Array> = {};
  let reading = LIVE2D_MODEL;
  const read = (name: string): Buffer => {
    reading = name;
    const buf = readFileSync(join(contentRoot, LIVE2D_DIR, name));
    files[name] = new Uint8Array(buf); // a copy of its own: a small Buffer shares its memory with others
    return buf;
  };
  try {
    const names = namedFiles(read(LIVE2D_MODEL).toString('utf8'));
    if (!names.every(staysInside)) return { ok: false, error: 'the model file names a file outside its folder' };
    for (const name of names) read(name.replaceAll('\\', '/'));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (reading === LIVE2D_MODEL && code === 'ENOENT') return { ok: false, error: `this copy has no Mochi in ${LIVE2D_DIR}` };
    return { ok: false, error: `cannot read ${reading}: ${code ?? (err as Error).message}` };
  }
  return { ok: true, files };
}
