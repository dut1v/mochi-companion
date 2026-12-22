// Looks at the drawn Mochi without showing a window: draws her in every mood and gesture, checks what a
// machine can check, and leaves picture sheets in work/live2d-check for the eyes.
// Run: npm.cmd run check:live2d [-- OPTIONS]
//   --scale 1.5    one screen scale instead of 1 and 1.5
//   --reel         a film of everything she does, reel.mp4
//   --only N       one sheet (0 = moods, in the order of page.ts)
//   --overlay      only Mochi's own built page
//   --speed        only what a frame costs
//   --root DIR     another folder that holds models/live2d/mochi: a trial model; its sheets go to sheets-SCALE-DIR
//   --only-3d      only the 3D body, for a PC without Live2D's files
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { LIVE2D_DIR, LIVE2D_RUNTIME, readLive2dFiles } from '../../src/main/overlay/live2d-files';

const root = join(__dirname, '..', '..');
const out = join(root, 'work', 'live2d-check');
const publicDir = join(root, 'vendor', 'cubism', 'public');
const vrm = join(root, 'models', 'mochi.vrm');

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : (process.argv[i + 1] ?? '');
};

/** Sheets are drawn by this many hidden windows at once. */
const PARTS = 5;
const SHEETS = 11;

async function main(): Promise<void> {
  const modelRoot = arg('--root') ?? root;
  const model = readLive2dFiles(modelRoot);
  const missing = LIVE2D_RUNTIME.filter((f) => !existsSync(join(publicDir, f)));
  // Without Live2D's files only the 3D body can be looked at (that also proves the check itself works).
  const only3d = process.argv.includes('--only-3d');
  if (!only3d && !model.ok) throw new Error(model.error);
  if (!only3d && missing.length > 0) throw new Error(`${missing[0]} is missing: run npm run setup:cubism`);

  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(readFileSync(join(root, 'src/renderer/index.html'), 'utf8'))?.[1];
  if (!csp) throw new Error('no Content-Security-Policy in src/renderer/index.html');
  const { build } = await import('vite');
  await build({
    configFile: false,
    root: __dirname,
    base: './',
    publicDir,
    logLevel: 'warn',
    plugins: [{ name: 'overlay-csp', transformIndexHtml: { order: 'pre', handler: (html) => html.replace('%OVERLAY_CSP%', csp) } }],
    build: { outDir: join(out, 'page'), emptyOutDir: true, chunkSizeWarningLimit: 2000, rollupOptions: { input: join(__dirname, 'page.html') } }
  });

  // The overlay's own guard against navigation, in a form the hidden window can load.
  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: {
      outDir: join(out, 'guard'),
      emptyOutDir: true,
      lib: { entry: join(root, 'src', 'main', 'overlay', 'navigation.ts'), formats: ['cjs'], fileName: () => 'navigation.cjs' }
    }
  });

  const electron = require('electron') as unknown as string; // outside Electron the package is the path of its exe
  const window = async (mode: string, scale: string, part = 0, parts = 1, more: object = {}): Promise<void> => {
    const name = [mode, scale, part, ...Object.values(more)].join('-').replace(/[^\w.-]/g, '_');
    const jobFile = join(out, 'jobs', `${name}.json`);
    const job = {
      name,
      mode,
      part,
      parts,
      out,
      page: join(out, 'page', 'page.html'),
      modelDir: resolve(modelRoot, LIVE2D_DIR),
      files: model.ok && model.kind === 'live2d' ? Object.keys(model.files) : [],
      vrm: part === 0 && mode !== 'speed' && existsSync(vrm) ? vrm : null,
      sheets: join(out, modelRoot === root ? `sheets-${scale}` : `sheets-${scale}-${basename(modelRoot)}`),
      film: join(out, 'reel.mp4'),
      app: join(root, 'out'),
      guard: join(out, 'guard', 'navigation.cjs'),
      timeoutS: 120,
      ...more
    };
    mkdirSync(join(out, 'jobs'), { recursive: true });
    writeFileSync(jobFile, JSON.stringify(job));
    const child = spawn(electron, [`--force-device-scale-factor=${scale}`, join(__dirname, 'main.cjs')], {
      windowsHide: true,
      env: { ...process.env, LIVE2D_CHECK_JOB: jobFile }
    });
    let said = '';
    child.stdout.on('data', (d: Buffer) => (said += d.toString()));
    child.stderr.on('data', (d: Buffer) => (said += d.toString()));
    const code = await new Promise<number | null>((resolve, reject) => child.once('error', reject).once('close', resolve));
    console.log(`${mode}, scale ${scale}${parts > 1 ? `, part ${part + 1} of ${parts}` : ''}:\n${said.trimEnd()}`);
    if (code !== 0) failed.push(name);
  };

  // The page she really lives in, as last built (npm run build), once per body and once with a file missing.
  const overlay = (scale: string): Promise<unknown> =>
    Promise.all([{ body: 'live2d' }, { body: 'live2d', broken: 'Mochi.physics3.json' }, { body: 'vrm' }].map((m) => window('overlay', scale, 0, 1, m)));

  const failed: string[] = [];
  const only = arg('--only');
  const scales = arg('--scale') ? [arg('--scale')!] : ['1', '1.5'];
  if (only !== undefined) await window('sheets', arg('--scale') ?? '1.5', Number(only), SHEETS);
  else if (process.argv.includes('--overlay')) await overlay(scales[0]!);
  else if (process.argv.includes('--speed')) await window('speed', scales[0]!);
  else if (only3d) await Promise.all(scales.map((s) => window('3d', s)));
  else if (process.argv.includes('--reel')) await window('reel', arg('--scale') ?? '1.5');
  else {
    await Promise.all(Array.from({ length: PARTS }, (_, part) => window('sheets', scales[0]!, part, PARTS)));
    if (scales[1]) await Promise.all(Array.from({ length: PARTS }, (_, part) => window('sheets', scales[1]!, part, PARTS)));
    await overlay(scales[0]!);
    await window('speed', scales[0]!); // alone: the others would slow it down
  }
  if (failed.length > 0) throw new Error(`failed: ${failed.join(', ')}`);
  console.log('live2d check: ok');
}

main().catch((err: unknown) => {
  console.error(`live2d check: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
