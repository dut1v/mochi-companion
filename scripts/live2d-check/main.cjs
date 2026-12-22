// The hidden window of the picture check (run.ts starts it). It never shows anything on the screen
// and keeps its own data folder, away from Mochi's.
const { app, BrowserWindow, ipcMain } = require('electron');
const { spawn } = require('node:child_process');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const job = JSON.parse(readFileSync(process.env.LIVE2D_CHECK_JOB, 'utf8'));
app.setPath('userData', join(job.out, 'user-data'));

const problems = [];
let film = null;
const finish = (code) => app.exit(code);
setTimeout(() => {
  console.error(`live2d check: no answer in ${job.timeoutS} s`);
  finish(1);
}, job.timeoutS * 1000);

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 400,
    height: 600,
    show: false,
    frame: false,
    transparent: true,
    skipTaskbar: true,
    webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, backgroundThrottling: false }
  });
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error') problems.push(`console: ${e.message}`);
    else if (e.level === 'warning') console.log(`  warning: ${e.message}`);
  });
  win.webContents.on('render-process-gone', (_e, d) => {
    console.error(`live2d check: the page died (${d.reason})`);
    finish(1);
  });

  ipcMain.handle('check:start', () => ({
    mode: job.mode,
    files: Object.fromEntries(job.files.map((name) => [name, new Uint8Array(readFileSync(join(job.modelDir, name)))])),
    vrm: job.vrm ? new Uint8Array(readFileSync(job.vrm)) : null
  }));
  ipcMain.handle('check:save', (_e, name, bytes) => {
    mkdirSync(job.sheets, { recursive: true });
    writeFileSync(join(job.sheets, name.replace(/[^\w.-]/g, '_')), bytes);
  });
  ipcMain.handle('check:frame', async (_e, width, height, rgba) => {
    if (!film) {
      const input = ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', '30', '-i', '-'];
      const output = ['-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', job.film];
      film = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...input, ...output], { stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true });
    }
    if (!film.stdin.write(rgba)) await new Promise((r) => film.stdin.once('drain', r));
  });
  ipcMain.on('check:done', async (_e, report) => {
    problems.push(...report.problems);
    for (const line of report.lines) console.log(`  ${line}`);
    const page = app.getAppMetrics().find((m) => m.pid === win.webContents.getOSProcessId());
    if (page) console.log(`  page memory: ${Math.round(page.memory.workingSetSize / 1024)} MB`);
    if (film) {
      film.stdin.end();
      await new Promise((r) => film.once('close', r));
    }
    for (const p of [...new Set(problems)]) console.error(`  PROBLEM: ${p}`);
    finish(problems.length > 0 ? 1 : 0);
  });

  win.loadFile(job.page);
});
