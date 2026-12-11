import { readFileSync } from 'node:fs';
import { resolveFromRoot } from '../../shared/settings';
import type { VrmFileResult } from '../../shared/types';

export function readVrmFile(root: string, vrmPath: string): VrmFileResult {
  if (typeof vrmPath !== 'string' || vrmPath === '') {
    return { ok: false, error: `invalid vrmPath: ${JSON.stringify(vrmPath)}` };
  }
  const full = resolveFromRoot(root, vrmPath);
  let buf: Buffer;
  try {
    buf = readFileSync(full);
  } catch (err) {
    return { ok: false, error: `cannot read ${full}: ${(err as Error).message}` };
  }
  if (buf.byteLength < 4 || buf.toString('latin1', 0, 4) !== 'glTF') {
    return { ok: false, error: `not a VRM/GLB file: ${full}` };
  }
  return { ok: true, data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) };
}
