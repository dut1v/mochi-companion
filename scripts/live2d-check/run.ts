// Looks at the drawn Mochi without showing a window: draws her in every mood and gesture, checks what a
// machine can check, and leaves picture sheets in work/live2d-check for the eyes.
// Run: npm.cmd run check:live2d [-- --scale 1.5] [-- --reel]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIVE2D_DIR, LIVE2D_RUNTIME, readLive2dFiles } from '../../src/main/overlay/live2d-files';

const root = join(__dirname, '..', '..');
const out = join(root, 'work', 'live2d-check');
const publicDir = join(root, 'vendor', 'cubism', 'public');
const vrm = join(root, 'models', 'mochi.vrm');

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : (process.argv[i + 1] ?? '');
};

async function main(): Promise<void> {
  const model = readLive2dFiles(root);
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

  const mode = only3d ? '3d' : process.argv.includes('--reel') ? 'reel' : 'check';
  const scales = arg('--scale') ? [arg('--scale')!] : mode === 'reel' ? ['1.5'] : ['1', '1.5'];
  const electron = require('electron') as unknown as string; // outside Electron the package is the path of its exe
  for (const scale of scales) {
    const job = {
      mode,
      out,
      page: join(out, 'page', 'page.html'),
      modelDir: join(root, LIVE2D_DIR),
      files: model.ok && model.kind === 'live2d' ? Object.keys(model.files) : [],
      vrm: existsSync(vrm) ? vrm : null,
      sheets: join(out, `sheets-${scale}`),
      film: join(out, 'reel.mp4'),
      timeoutS: 120
    };
    mkdirSync(out, { recursive: true });
    const jobFile = join(out, 'job.json');
    writeFileSync(jobFile, JSON.stringify(job));
    console.log(`live2d check: ${mode}, scale ${scale}`);
    const r = spawnSync(electron, [`--force-device-scale-factor=${scale}`, join(__dirname, 'main.cjs')], {
      stdio: 'inherit',
      windowsHide: true,
      env: { ...process.env, LIVE2D_CHECK_JOB: jobFile }
    });
    if (r.status !== 0) throw new Error(`failed at scale ${scale}`);
  }
  console.log('live2d check: ok');
}

main().catch((err: unknown) => {
  console.error(`live2d check: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
