import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BodyFilesResult, BodyKind } from '../../shared/types';
import { readVrmFile } from './vrm-file';

/** Where the drawn model lives, under contentRoot. Never in git. */
export const LIVE2D_DIR = 'models/live2d/mochi';
export const LIVE2D_MODEL = 'Mochi.model3.json';
/** Live2D's own code next to the page (scripts/setup-cubism.ts puts it there). Never in git. */
export const LIVE2D_RUNTIME = ['cubism/live2dcubismcore.min.js', 'cubism/framework.js'] as const;

/** Whether this copy of the program can show the drawn body at all. */
export function live2dAvailable(o: { contentRoot: string; pageDir: string; exists(path: string): boolean }): boolean {
  return (
    o.exists(join(o.contentRoot, LIVE2D_DIR, LIVE2D_MODEL)) && LIVE2D_RUNTIME.every((f) => o.exists(join(o.pageDir, f)))
  );
}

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
    if (!names.every(staysInside)) return { ok: false, kind: 'live2d', error: 'the model file names a file outside its folder' };
    for (const name of names) read(name.replaceAll('\\', '/'));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return { ok: false, kind: 'live2d', error: `cannot read ${reading}: ${code ?? (err as Error).message}` };
  }
  return { ok: true, kind: 'live2d', files };
}

/** What the overlay page shows: the chosen body, or 3D when this copy has no drawn one. */
export function readBody(o: {
  contentRoot: string;
  body: BodyKind;
  vrmPath: string;
  available: boolean;
  log(line: string): void;
}): BodyFilesResult {
  if (o.body === 'live2d') {
    if (o.available) return readLive2dFiles(o.contentRoot);
    o.log('[overlay] the drawn body is not in this copy, showing 3D');
  }
  const vrm = readVrmFile(o.contentRoot, o.vrmPath);
  return { ...vrm, kind: 'vrm' };
}
