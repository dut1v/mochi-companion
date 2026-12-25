import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { pickSdkZip, planSdkFiles, prepareCubism, TAR } from './setup-cubism';

describe('pickSdkZip', () => {
  it('takes the newest SDK for Web', () => {
    expect(
      pickSdkZip([
        'CubismSdkForNative-5-r.5.zip',
        'CubismSdkForWeb-4-r.7.zip',
        'CubismSdkForWeb-5-r.4.zip',
        'CubismSdkForWeb-5-r.5.zip',
        'CubismSdkForWeb-5-r.5 (1).zip.part',
        'notes.txt'
      ])
    ).toBe('CubismSdkForWeb-5-r.5.zip');
    expect(pickSdkZip(['CubismSdkForWeb-5-r.9.zip', 'CubismSdkForWeb-5-r.10.zip'])).toBe('CubismSdkForWeb-5-r.10.zip');
    expect(pickSdkZip(['CubismSdkForWeb-5-r.5-beta.1.zip', 'CubismSdkForWeb-5-r.5.zip'])).toBe('CubismSdkForWeb-5-r.5.zip');
    expect(pickSdkZip(['CubismSdkForWeb-5-r.5 (1).zip'])).toBe('CubismSdkForWeb-5-r.5 (1).zip');
  });
  it('nothing to take', () => {
    expect(pickSdkZip([])).toBeNull();
    expect(pickSdkZip(['CubismSdkForNative-5-r.5.zip'])).toBeNull();
  });
});

// Stand-ins written for this test: nothing here comes from Live2D.
const CLASSES: Record<string, string> = {
  live2dcubismframework: 'CubismFramework, Option, LogLevel',
  'model/cubismusermodel': 'CubismUserModel',
  cubismmodelsettingjson: 'CubismModelSettingJson',
  'math/cubismmatrix44': 'CubismMatrix44',
  'physics/cubismphysics': 'CubismPhysics',
  'rendering/cubismrenderer_webgl': 'CubismRenderer_WebGL'
};
const sdk = (top: string): Record<string, string> => ({
  [`${top}/LICENSE.md`]: 'whole',
  [`${top}/Core/live2dcubismcore.min.js`]: 'var Live2DCubismCore = {};',
  [`${top}/Core/live2dcubismcore.js`]: 'big',
  [`${top}/Core/LICENSE.md`]: 'core terms',
  [`${top}/Core/RedistributableFiles.txt`]: 'live2dcubismcore.min.js',
  [`${top}/Framework/LICENSE.md`]: 'framework terms',
  [`${top}/Framework/Shaders/WebGL/a.frag`]: 'void main() { /* a */ }',
  [`${top}/Framework/Shaders/WebGL/b.vert`]: 'void main() { /* b */ }',
  [`${top}/Samples/TypeScript/Demo/src/main.ts`]: 'broken(',
  ...Object.fromEntries(
    Object.entries(CLASSES).map(([file, names]) => [
      `${top}/Framework/src/${file}.ts`,
      names.split(', ').map((n) => `export class ${n} { private readonly id: string = '${n}'; name(): string { return this.id; } }`).join('\n')
    ])
  )
});

describe('planSdkFiles', () => {
  it.each(['CubismSdkForWeb-5-r.5', 'any/where'])('finds the parts under %s', (top) => {
    expect(planSdkFiles(Object.keys(sdk(top)))).toEqual({
      core: `${top}/Core/live2dcubismcore.min.js`,
      frameworkSrc: `${top}/Framework/src`,
      shaders: [`${top}/Framework/Shaders/WebGL/a.frag`, `${top}/Framework/Shaders/WebGL/b.vert`],
      licenses: [`${top}/LICENSE.md`, `${top}/Core/LICENSE.md`, `${top}/Core/RedistributableFiles.txt`, `${top}/Framework/LICENSE.md`]
    });
  });
  it.each(['Core/live2dcubismcore.min.js', 'Framework/src/live2dcubismframework.ts'])('refuses an archive without %s', (part) => {
    const names = Object.keys(sdk('x')).filter((n) => n !== `x/${part}`);
    expect(() => planSdkFiles(names)).toThrow('not the Cubism SDK for Web');
  });
  it('refuses an archive without license texts or shaders', () => {
    const names = Object.keys(sdk('x'));
    expect(() => planSdkFiles(names.filter((n) => !n.endsWith('LICENSE.md')))).toThrow('no license texts');
    expect(() => planSdkFiles(names.filter((n) => !n.includes('Shaders')))).toThrow('no shaders');
  });
});

describe('prepareCubism', () => {
  it('builds one script out of the archive and leaves nothing else behind', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'neko-cubism-'));
    const top = 'CubismSdkForWeb-5-r.5';
    for (const [path, text] of Object.entries(sdk(top))) {
      mkdirSync(dirname(join(tmp, path)), { recursive: true });
      writeFileSync(join(tmp, path), text);
    }
    const zip = join(tmp, `${top}.zip`);
    execFileSync(TAR, ['-a', '-cf', zip, '-C', tmp, top]);
    const out = join(tmp, 'vendor', 'cubism');
    mkdirSync(join(out, 'licenses', 'Old'), { recursive: true });
    mkdirSync(join(out, 'public', 'cubism', 'old'), { recursive: true });
    writeFileSync(join(out, 'public', 'live2d-logo.png'), 'logo'); // the logo is not in the SDK: it has to stay

    await prepareCubism(zip, out);

    expect(readdirSync(out).sort()).toEqual(['licenses', 'public', 'version.txt']);
    expect(readFileSync(join(out, 'version.txt'), 'utf8').trim()).toBe(`${top}.zip`);
    expect(readFileSync(join(out, 'public/cubism/live2dcubismcore.min.js'), 'utf8')).toBe('var Live2DCubismCore = {};');
    expect(readdirSync(join(out, 'public/cubism')).sort()).toEqual(['framework.js', 'live2dcubismcore.min.js']);
    expect(readFileSync(join(out, 'licenses/Core/LICENSE.md'), 'utf8')).toBe('core terms');
    expect(readFileSync(join(out, 'licenses/Framework/LICENSE.md'), 'utf8')).toBe('framework terms');
    expect(existsSync(join(out, 'licenses/Old'))).toBe(false);
    expect(readFileSync(join(out, 'public/live2d-logo.png'), 'utf8')).toBe('logo');

    const js = readFileSync(join(out, 'public/cubism/framework.js'), 'utf8');
    const seen = runInNewContext(`${js}; ({ names: Object.keys(MochiCubism).sort(), shaders: MochiCubism.shaders, one: new MochiCubism.CubismPhysics().name() })`);
    expect(seen.names).toEqual(
      ['CubismFramework', 'CubismMatrix44', 'CubismModelSettingJson', 'CubismPhysics', 'CubismRenderer_WebGL', 'CubismUserModel', 'LogLevel', 'Option', 'shaders']
    );
    expect({ ...seen.shaders }).toEqual({ 'a.frag': 'void main() { /* a */ }', 'b.vert': 'void main() { /* b */ }' });
    expect(seen.one).toBe('CubismPhysics');
  }, 30_000);
});
