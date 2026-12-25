// Takes Live2D's code for the drawn Mochi out of the Cubism SDK for Web that you downloaded yourself
// from https://www.live2d.com/en/sdk/download/web/ (accepting their license there).
// Run: npm.cmd run setup:cubism [-- path\to\CubismSdkForWeb-5-r.5.zip]
// Without a path it takes the newest one from Downloads. The result, vendor/cubism, never goes into git.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, posix, resolve } from 'node:path';

const CORE = 'Core/live2dcubismcore.min.js';
const FRAMEWORK_SRC = 'Framework/src';
const SHADERS = 'Framework/Shaders/WebGL/';
const REQUIRED_LICENSES = ['Core/LICENSE.md', 'Framework/LICENSE.md'];
const LICENSES = ['LICENSE.md', 'Core/LICENSE.md', 'Core/RedistributableFiles.txt', 'Framework/LICENSE.md'];

/** Windows' own tar: it reads zip files too. */
export const TAR = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe');

export interface SdkFiles {
  core: string;
  frameworkSrc: string;
  shaders: string[];
  licenses: string[];
}

/** Newest CubismSdkForWeb-*.zip by its version, e.g. 5-r.5 > 5-r.4 > 4-r.7. */
export function pickSdkZip(names: string[]): string | null {
  const found = names.flatMap((name) => {
    const m = /^CubismSdkForWeb-(\d+)-r\.(\d+)(-[a-z][\w.]*)?(?: \(\d+\))?\.zip$/i.exec(name);
    return m ? [{ name, order: [Number(m[1]), Number(m[2]), m[3] ? 0 : 1] }] : []; // a beta comes before its release
  });
  found.sort((a, b) => b.order[0]! - a.order[0]! || b.order[1]! - a.order[1]! || b.order[2]! - a.order[2]!);
  return found[0]?.name ?? null;
}

/** What to take out of the archive; throws when it is not the SDK for Web. */
export function planSdkFiles(paths: string[]): SdkFiles {
  const cores = paths.filter((p) => p === CORE || p.endsWith(`/${CORE}`)).sort((a, b) => a.length - b.length);
  const top = cores[0]?.slice(0, -CORE.length);
  if (top === undefined || !paths.includes(`${top}${FRAMEWORK_SRC}/live2dcubismframework.ts`)) {
    throw new Error('not the Cubism SDK for Web');
  }
  if (!REQUIRED_LICENSES.every((l) => paths.includes(top + l))) throw new Error('no license texts in the archive');
  const shaders = paths.filter((p) => p.startsWith(top + SHADERS) && /\.(vert|frag)$/.test(p)).sort();
  if (shaders.length === 0) throw new Error('no shaders in the archive');
  return {
    core: top + CORE,
    frameworkSrc: top + FRAMEWORK_SRC,
    shaders,
    licenses: LICENSES.map((l) => top + l).filter((p) => paths.includes(p))
  };
}

/** Unpacks what is needed from the archive and builds it into outDir (vendor/cubism), replacing what was there. */
export async function prepareCubism(zip: string, outDir: string): Promise<void> {
  const tar = (...args: string[]) => execFileSync(TAR, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const plan = planSdkFiles(tar('-tf', zip).split(/\r?\n/));
  const top = plan.core.slice(0, -CORE.length);
  mkdirSync(outDir, { recursive: true });
  const work = mkdtempSync(join(outDir, '.unpack-'));
  try {
    const sdk = join(work, 'sdk');
    mkdirSync(sdk);
    tar('-xf', zip, '-C', sdk, plan.core, plan.frameworkSrc, ...plan.shaders, ...plan.licenses);

    const entry = join(sdk, top, 'entry.ts');
    const shaderImports = plan.shaders.map((p, i) => `import shader${i} from './${p.slice(top.length)}?raw';`);
    const shaderTable = plan.shaders.map((p, i) => `${JSON.stringify(posix.basename(p))}: shader${i}`);
    writeFileSync(
      entry,
      [
        readFileSync(join(__dirname, 'cubism-entry.ts'), 'utf8'),
        ...shaderImports,
        `export const shaders: Record<string, string> = { ${shaderTable.join(', ')} };`,
        ''
      ].join('\n')
    );

    const ready = join(work, 'public');
    const { build } = await import('vite');
    await build({
      configFile: false,
      root: join(sdk, top),
      publicDir: false,
      logLevel: 'warn',
      build: {
        outDir: join(ready, 'cubism'),
        emptyOutDir: true,
        minify: false,
        lib: { entry, formats: ['iife'], name: 'MochiCubism', fileName: () => 'framework.js' }
      }
    });
    copyFileSync(join(sdk, plan.core), join(ready, 'cubism', basename(plan.core)));
    const licenses = join(work, 'licenses');
    for (const p of plan.licenses) {
      const to = join(licenses, p.slice(top.length));
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(join(sdk, p), to);
    }

    // Everything is built: only now the old result goes. Live2D's logo in public/ is not from the SDK and stays.
    mkdirSync(join(outDir, 'public'), { recursive: true });
    for (const [from, name] of [[join(ready, 'cubism'), 'public/cubism'], [licenses, 'licenses']] as const) {
      rmSync(join(outDir, name), { recursive: true, force: true });
      renameSync(from, join(outDir, name));
    }
    writeFileSync(join(outDir, 'version.txt'), `${basename(zip)}\n`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const downloads = join(homedir(), 'Downloads');
  let zip = process.argv[2];
  if (!zip) {
    const name = pickSdkZip(readdirSync(downloads));
    if (!name) {
      throw new Error(
        `no CubismSdkForWeb-*.zip in ${downloads}\nDownload it from https://www.live2d.com/en/sdk/download/web/ and run this again.`
      );
    }
    zip = join(downloads, name);
  }
  const outDir = join(__dirname, '..', 'vendor', 'cubism');
  await prepareCubism(resolve(zip), outDir);
  console.log(`setup-cubism: ready in ${outDir} (from ${basename(zip)})`);
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(`setup-cubism: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
