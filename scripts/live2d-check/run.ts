// Looks at the drawn Mochi without showing a window: draws her in every mood and gesture, checks what a
// machine can check, and leaves picture sheets in work/live2d-check for the eyes.
// Run: npm.cmd run check:live2d [-- OPTIONS]
//   --outfit dress-night  one outfit instead of every one, with all its sheets
//   --scale 1.5    one screen scale instead of 1 and 1.5
//   --reel         a film of everything she does, reel.mp4
//   --only N       one sheet (0 = moods, in the order of page.ts)
//   --overlay      only Mochi's own built page
//   --speed        only what a frame costs
//   --root DIR     another folder that holds models/live2d/...: a trial model
// Without --outfit the drawn models get everything, their other colours only Mochi's own page: a look changes one picture.
// The sheets of an outfit or a trial model go to a folder of their own: sheets-SCALE[-OUTFIT][-DIR].
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { CUT_DIRS, LIVE2D_RUNTIME, lookFile, outfitsHere, readLive2dFiles } from '../../src/main/overlay/live2d-files';
import { OUTFITS, WARDROBE, isAsDrawn, isOutfit, type Outfit } from '../../src/shared/outfits';

const root = join(__dirname, '..', '..');
const out = join(root, 'work', 'live2d-check');
const publicDir = join(root, 'vendor', 'cubism', 'public');

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : (process.argv[i + 1] ?? '');
};

/** Sheets are drawn by this many hidden windows at once. */
const PARTS = 5;
const SHEETS = 11;

async function main(): Promise<void> {
  const modelRoot = arg('--root') ?? root;
  const asked = arg('--outfit');
  if (asked !== undefined && !isOutfit(asked)) throw new Error(`no outfit ${asked}: ${OUTFITS.join(', ')}`);
  const outfits = asked ? [asked] : modelRoot === root ? [...OUTFITS] : outfitsHere(modelRoot);
  if (outfits.length === 0) throw new Error(`no model in ${modelRoot}`);
  /** For the hidden window: where each file of an outfit lies, by its name in the model. */
  const modelOf = (outfit: Outfit): { files: [string, string][] } => {
    // Here another outfit must not stand in for a broken one.
    const refuse = (line: string): never => {
      throw new Error(line);
    };
    const model = readLive2dFiles(modelRoot, outfit, refuse);
    if (!model.ok) throw new Error(model.error);
    const look = lookFile(outfit);
    const place = (name: string) => (look && name.endsWith('.png') ? look : join(CUT_DIRS[WARDROBE[outfit].cut], name));
    return { files: Object.keys(model.files).map((name) => [name, resolve(modelRoot, place(name))]) };
  };
  const models = new Map(outfits.map((o) => [o, modelOf(o)]));
  const missing = LIVE2D_RUNTIME.filter((f) => !existsSync(join(publicDir, f)));
  if (missing.length > 0) throw new Error(`${missing[0]} is missing: run npm run setup:cubism`);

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
  const failed: string[] = [];
  const window = async (outfit: Outfit, mode: string, scale: string, part = 0, parts = 1, more: { broken?: string } = {}): Promise<void> => {
    const name = [outfit, mode, scale, part, ...Object.values(more)].join('-').replace(/[^\w.-]/g, '_');
    const tail = (outfit === 'vest' ? '' : `-${outfit}`) + (modelRoot === root ? '' : `-${basename(modelRoot)}`);
    const base = WARDROBE[outfit].cut;
    const other = base !== outfit ? base : outfits.find((o) => o !== outfit);
    const jobFile = join(out, 'jobs', `${name}.json`);
    const job = {
      name,
      mode,
      part,
      parts,
      out,
      page: join(out, 'page', 'page.html'),
      ...models.get(outfit)!,
      other: other && (models.get(other) ?? modelOf(other)), // what she changes into
      sheets: join(out, `sheets-${scale}${tail}`),
      film: join(out, `reel${tail}.mp4`),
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
    console.log(`${outfit}: ${mode}, scale ${scale}${parts > 1 ? `, part ${part + 1} of ${parts}` : ''}:\n${said.trimEnd()}`);
    if (code !== 0) failed.push(name);
  };
  /** A few windows at a time: every one of them draws on the graphics card. */
  const inTurns = async (jobs: (() => Promise<unknown>)[], atOnce: number): Promise<void> => {
    const queue = [...jobs];
    await Promise.all(Array.from({ length: atOnce }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) await job();
    }));
  };

  // The page she really lives in, as last built (npm run build), once whole and once with a file of the model missing.
  const overlay = (outfit: Outfit, scale: string): Promise<unknown> =>
    Promise.all([{}, { broken: 'Mochi.physics3.json' }].map((m) => window(outfit, 'overlay', scale, 0, 1, m)));

  const only = arg('--only');
  const scales = arg('--scale') ? [arg('--scale')!] : ['1', '1.5'];
  const looks = asked ? [] : outfits.filter((o) => !isAsDrawn(o));
  for (const outfit of outfits.filter((o) => !looks.includes(o))) {
    const look = (mode: string, scale: string, part?: number, parts?: number) => window(outfit, mode, scale, part, parts);
    if (only !== undefined) await look('sheets', arg('--scale') ?? '1.5', Number(only), SHEETS);
    else if (process.argv.includes('--overlay')) await overlay(outfit, scales[0]!);
    else if (process.argv.includes('--speed')) await look('speed', scales[0]!);
    else if (process.argv.includes('--reel')) await look('reel', arg('--scale') ?? '1.5');
    else {
      await Promise.all(Array.from({ length: PARTS }, (_, part) => look('sheets', scales[0]!, part, PARTS)));
      if (scales[1]) await Promise.all(Array.from({ length: PARTS }, (_, part) => look('sheets', scales[1]!, part, PARTS)));
      await overlay(outfit, scales[0]!);
      await look('speed', scales[0]!); // alone: the others would slow it down
    }
  }
  if (only === undefined && !process.argv.includes('--speed') && !process.argv.includes('--reel')) {
    await inTurns(looks.map((o) => () => window(o, 'overlay', scales[0]!)), PARTS);
  }
  if (failed.length > 0) throw new Error(`failed: ${failed.join(', ')}`);
  console.log('live2d check: ok');
}

main().catch((err: unknown) => {
  console.error(`live2d check: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
