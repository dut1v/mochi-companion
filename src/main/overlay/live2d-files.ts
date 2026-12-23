import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUTFITS, WARDROBE, isAsDrawn, type Cut, type Outfit } from '../../shared/outfits';
import { BUILT_IN, type BuiltIn } from '../../shared/personalities';
import type { BodyFilesResult, Faces } from '../../shared/types';

/** Where her models live, one folder per cut, under contentRoot. Never in git. */
export const CUT_DIRS: Record<Cut, string> = {
  vest: 'models/live2d/mochi',
  dress: 'models/live2d/mochi-dress',
  sailor: 'models/live2d/mochi-sailor',
  hoodie: 'models/live2d/mochi-hoodie',
  pinafore: 'models/live2d/mochi-pinafore',
  winter: 'models/live2d/mochi-winter'
};
/** The colours of the other outfits, and a small picture of every one. Never in git. */
export const LOOKS_DIR = 'models/live2d/looks';
/** The texture that turns the model of its cut into this outfit; null: the model is it, as drawn. */
export const lookFile = (outfit: Outfit): string | null => (isAsDrawn(outfit) ? null : `${LOOKS_DIR}/${outfit}.png`);
/** Her picture in this outfit, for the Outfits window. */
export const cardFile = (outfit: Outfit): string => `${LOOKS_DIR}/cards/${outfit}.png`;
/** Her face as this personality, for its card in Settings. */
export const faceFile = (p: BuiltIn): string => `${LOOKS_DIR}/faces/${p}.png`;
export const LIVE2D_MODEL = 'Mochi.model3.json';
/** Live2D's own code next to the page (scripts/setup-cubism.ts puts it there). Never in git. */
export const LIVE2D_RUNTIME = ['cubism/live2dcubismcore.min.js', 'cubism/framework.js'] as const;

function references(modelText: string): Record<string, unknown> {
  const model: unknown = JSON.parse(modelText.replace(/^\uFEFF/, ''));
  const refs = (model as { FileReferences?: Record<string, unknown> } | null)?.FileReferences;
  if (typeof refs !== 'object' || refs === null) throw new Error('no FileReferences');
  return refs;
}
const textures = (refs: Record<string, unknown>): unknown[] => (Array.isArray(refs.Textures) ? (refs.Textures as unknown[]) : []);

/** Every "File" the model names, plus its moc, textures and physics. DisplayInfo is only for the editor. */
export function namedFiles(modelText: string): unknown[] {
  const refs = references(modelText);
  const files = (list: unknown): unknown[] =>
    Array.isArray(list) ? list.map((x) => (x as { File?: unknown } | null)?.File) : [];
  return [
    refs.Moc,
    ...textures(refs),
    ...(refs.Physics === undefined ? [] : [refs.Physics]),
    ...files(refs.Expressions),
    ...Object.values((refs.Motions ?? {}) as Record<string, unknown>).flatMap(files)
  ];
}

function staysInside(name: unknown): name is string {
  return typeof name === 'string' && !/^[\\/]|:/.test(name) && !name.split(/[\\/]/).some((part) => part === '..' || part === '');
}

/** The model file and everything it refers to except DisplayInfo, keyed by path inside the model folder. */
function readOutfit(contentRoot: string, outfit: Outfit): BodyFilesResult {
  const dir = CUT_DIRS[WARDROBE[outfit].cut];
  const look = lookFile(outfit);
  const files: Record<string, Uint8Array> = {};
  let reading = LIVE2D_MODEL;
  /** `from`: where it lies, when that is not the model's own folder. */
  const read = (name: string, from?: string): Buffer => {
    reading = from ?? name;
    const buf = readFileSync(join(contentRoot, from ?? join(dir, name)));
    files[name] = new Uint8Array(buf); // a copy of its own: a small Buffer shares its memory with others
    return buf;
  };
  try {
    const model = read(LIVE2D_MODEL).toString('utf8');
    const names = namedFiles(model);
    if (!names.every(staysInside)) return { ok: false, error: 'the model file names a file outside its folder' };
    const drawn = textures(references(model));
    if (look !== null && drawn.length !== 1) return { ok: false, error: `its model has ${drawn.length} textures instead of one` };
    for (const name of names) read(name.replaceAll('\\', '/'), look !== null && name === drawn[0] ? look : undefined);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (reading === LIVE2D_MODEL && code === 'ENOENT') return { ok: false, error: `this copy has no Mochi in ${dir}` };
    return { ok: false, error: `cannot read ${reading}: ${code ?? (err as Error).message}` };
  }
  return { ok: true, files };
}

/** The outfits this copy has. */
export function outfitsHere(contentRoot: string): Outfit[] {
  return OUTFITS.filter((o) => {
    const needs = [`${CUT_DIRS[WARDROBE[o].cut]}/${LIVE2D_MODEL}`, lookFile(o)];
    return needs.every((file) => file === null || existsSync(join(contentRoot, file)));
  });
}

const readPicture = (contentRoot: string, file: string): Uint8Array | null => {
  try {
    return new Uint8Array(readFileSync(join(contentRoot, file)));
  } catch {
    return null; // the window shows its name alone
  }
};

export const readCard = (contentRoot: string, outfit: Outfit): Uint8Array | null => readPicture(contentRoot, cardFile(outfit));

export function readFaces(contentRoot: string): Faces {
  const faces: Faces = {};
  for (const p of BUILT_IN) {
    const face = readPicture(contentRoot, faceFile(p));
    if (face) faces[p] = face;
  }
  return faces;
}

/** Her files in this outfit. When it cannot be read she comes in another one, of the same cut if possible, rather than not at all. */
export function readLive2dFiles(contentRoot: string, outfit: Outfit, log?: (line: string) => void): BodyFilesResult {
  const wanted = readOutfit(contentRoot, outfit);
  if (wanted.ok) return wanted;
  const sameCut = (o: Outfit): boolean => WARDROBE[o].cut === WARDROBE[outfit].cut;
  const others = outfitsHere(contentRoot).filter((o) => o !== outfit);
  for (const other of [...others.filter(sameCut), ...others.filter((o) => !sameCut(o))]) {
    const body = readOutfit(contentRoot, other);
    if (!body.ok) continue;
    log?.(`[overlay] no ${outfit} (${wanted.error}): showing the ${other}`);
    return body;
  }
  return wanted;
}
