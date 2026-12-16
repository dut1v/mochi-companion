import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { checkVrmFile, readVrmFile } from './vrm-file';

describe('readVrmFile', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'neko-'));
  });

  it('reports a missing file with its path', () => {
    const r = readVrmFile(tmp, 'missing.vrm');
    expect(r).toEqual({ ok: false, error: expect.stringContaining('missing.vrm') });
  });
  it('rejects a file that is not GLB', () => {
    writeFileSync(join(tmp, 'b.vrm'), 'hello');
    expect(readVrmFile(tmp, 'b.vrm')).toMatchObject({ ok: false });
  });
  it('returns bytes for a GLB file', () => {
    writeFileSync(join(tmp, 'a.vrm'), Buffer.concat([Buffer.from('glTF'), Buffer.alloc(8)]));
    const r = readVrmFile(tmp, 'a.vrm');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.byteLength).toBe(12);
  });
  it('reports an error instead of throwing for a non-string path', () => {
    expect(readVrmFile(tmp, 42 as unknown as string)).toMatchObject({ ok: false });
  });
});

describe('checkVrmFile', () => {
  it('accepts glTF and refuses other files and missing paths', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'neko-'));
    writeFileSync(join(tmp, 'a.vrm'), Buffer.concat([Buffer.from('glTF'), Buffer.alloc(8)]));
    writeFileSync(join(tmp, 'b.vrm'), 'hello');
    writeFileSync(join(tmp, 'c.vrm'), 'gl');
    expect(checkVrmFile(join(tmp, 'a.vrm'))).toBeNull();
    expect(checkVrmFile(join(tmp, 'b.vrm'))).toBe('Not a VRM file.');
    expect(checkVrmFile(join(tmp, 'c.vrm'))).toBe('Not a VRM file.');
    expect(checkVrmFile(join(tmp, 'missing.vrm'))).toBe("Can't read that file.");
    expect(checkVrmFile(tmp)).toBe("Can't read that file.");
  });
});
