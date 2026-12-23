import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUTFITS, type BodyFilesResult, type Outfit } from '../../shared/types';

/** Where her model lives, one folder per outfit, under contentRoot. Never in git. */
export const OUTFIT_DIRS: Record<Outfit, string> = {
  vest: 'models/live2d/mochi',
  dress: 'models/live2d/mochi-dress'
};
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
function readModel(contentRoot: string, dir: string): BodyFilesResult {
  const files: Record<string, Uint8Array> = {};
  let reading = LIVE2D_MODEL;
  const read = (name: string): Buffer => {
    reading = name;
    const buf = readFileSync(join(contentRoot, dir, name));
    files[name] = new Uint8Array(buf); // a copy of its own: a small Buffer shares its memory with others
    return buf;
  };
  try {
    const names = namedFiles(read(LIVE2D_MODEL).toString('utf8'));
    if (!names.every(staysInside)) return { ok: false, error: 'the model file names a file outside its folder' };
    for (const name of names) read(name.replaceAll('\\', '/'));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (reading === LIVE2D_MODEL && code === 'ENOENT') return { ok: false, error: `this copy has no Mochi in ${dir}` };
    return { ok: false, error: `cannot read ${reading}: ${code ?? (err as Error).message}` };
  }
  return { ok: true, files };
}

/** The outfits this copy has. */
export function outfitsHere(contentRoot: string): Outfit[] {
  return OUTFITS.filter((o) => existsSync(join(contentRoot, OUTFIT_DIRS[o], LIVE2D_MODEL)));
}

/** Her files in this outfit. When it cannot be read she comes in another one rather than not at all. */
export function readLive2dFiles(contentRoot: string, outfit: Outfit, log?: (line: string) => void): BodyFilesResult {
  const wanted = readModel(contentRoot, OUTFIT_DIRS[outfit]);
  if (wanted.ok) return wanted;
  for (const other of outfitsHere(contentRoot)) {
    if (other === outfit) continue;
    const body = readModel(contentRoot, OUTFIT_DIRS[other]);
    if (!body.ok) continue;
    log?.(`[overlay] no ${outfit} (${wanted.error}): showing the ${other}`);
    return body;
  }
  return wanted;
}
