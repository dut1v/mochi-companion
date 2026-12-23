// The hidden window of the picture check (run.ts starts it). It never shows anything on the screen
// and keeps its own data folder, away from Mochi's.
const { app, BrowserWindow, ipcMain } = require('electron');
const { spawn } = require('node:child_process');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

// Electron would show an error box on the screen.
for (const event of ['uncaughtException', 'unhandledRejection']) {
  process.on(event, (err) => {
    console.error(`live2d check: ${err instanceof Error ? err.stack : err}`);
    app.exit(1);
  });
}

const job = JSON.parse(readFileSync(process.env.LIVE2D_CHECK_JOB, 'utf8'));
app.setPath('userData', join(job.out, 'user-data', job.name));

const problems = [];
let film = null;
const finish = (code) => app.exit(code);
setTimeout(() => {
  console.error(`live2d check: no answer in ${job.timeoutS} s`);
  finish(1);
}, job.timeoutS * 1000);

const { keepOnPage } = require(job.guard);

const modelFiles = ({ modelDir, files } = job) => Object.fromEntries(files.map((name) => [name, new Uint8Array(readFileSync(join(modelDir, name)))]));

/** Mochi's own built page, with stand-ins for everything the main process would answer. */
async function overlay(win) {
  let files = modelFiles();
  if (job.broken) delete files[job.broken];
  ipcMain.handle('overlay:get-body', () => ({ ok: true, files }));
  ipcMain.handle('voice:config', () => ({ enabled: false, volume: 0, silenceMs: 800 }));
  const nextReady = () => new Promise((r) => ipcMain.once('app:renderer-ready', () => r(true)));
  const ready = nextReady();
  keepOnPage(win.webContents); // the overlay's own guard: she has to start over in spite of it
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await win.loadFile(join(job.app, 'renderer', 'index.html'));
  const look = () =>
    win.webContents.executeJavaScript(`(() => {
      const c = document.getElementById('stage'), e = document.getElementById('error');
      const copy = document.createElement('canvas'); copy.width = c.width; copy.height = c.height;
      const ctx = copy.getContext('2d'); ctx.drawImage(c, 0, 0);
      const { data } = ctx.getImageData(0, 0, c.width, c.height);
      let solid = 0, sum = 0; const color = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 128) { solid++; for (let k = 0; k < 3; k++) color[k] += data[i + k]; }
        sum = (sum * 31 + data[i] + data[i + 3]) % 1000003;
      }
      return { solid: solid / (c.width * c.height), sum, color: color.map((v) => Math.round(v / Math.max(1, solid))), error: e.hidden ? null : e.textContent, text: document.body.innerText.trim() };
    })()`);
  if (job.broken) {
    await wait(2500);
    const seen = await look();
    if (!seen.error || !seen.error.includes(job.broken) || !seen.error.includes('start Mochi again')) problems.push(`a broken model shows: ${seen.error}`);
    // The page is right to complain here.
    for (let i = problems.length - 1; i >= 0; i--) if (problems[i].startsWith('console: [overlay]')) problems.splice(i, 1);
    console.log(`  a model without ${job.broken} says: ${JSON.stringify(seen.error)}`);
  } else {
    const started = (page) => Promise.race([page, wait(8000).then(() => false)]);
    if (!(await started(ready))) problems.push('the page is not ready after 8 s');
    await wait(1200);
    const first = await look();
    win.webContents.send('overlay:cursor', { x: 900, y: 300 }, { x: 0, y: 0, width: 400, height: 600 });
    win.webContents.send('app:notice', { text: 'It is only a check, baka.', emotion: 'happy', holdMs: 5000 });
    await wait(1500);
    const second = await look();
    if (first.error || second.error) problems.push(`the page says: ${first.error ?? second.error}`);
    if (first.solid < 0.05) problems.push('the page is empty');
    if (first.sum === second.sum) problems.push('she does not move');
    if (!second.text.includes('baka')) problems.push('the bubble does not show');
    console.log(`  ${(first.solid * 100).toFixed(1)} % of the window is her`);
    // What a driver update does to her, twice in a row: without the app's setting Chromium gives the page no WebGL then.
    // (After three crashes within minutes it turns the graphics card off for the whole program.)
    for (let i = 1; i <= 2; i++) {
      const back = nextReady();
      const crasher = new BrowserWindow({ show: false });
      crasher.loadURL('chrome://gpucrash').catch(() => {});
      const came = await started(back);
      crasher.destroy();
      await wait(700);
      const after = await look();
      if (came && !after.error && after.solid > 0.05) continue;
      problems.push(`she does not come back after graphics crash ${i}: ${after.error ?? (came ? 'no picture' : 'the page did not start over')}`);
      break;
    }
    mkdirSync(job.sheets, { recursive: true });
    await win.webContents.capturePage(); // a hidden window answers the first time with an old picture
    await wait(300);
    writeFileSync(join(job.sheets, 'overlay.png'), (await win.webContents.capturePage()).toPNG());
    // Another outfit from the settings: the page loads again and asks for her files (src/main/index.ts).
    if (job.other) {
      const before = await look();
      files = modelFiles(job.other);
      const back = nextReady();
      win.webContents.reload();
      const came = await started(back);
      await wait(1200);
      const after = await look();
      const change = Math.max(...after.color.map((v, k) => Math.abs(v - before.color[k])));
      console.log(`  her mean colour in the other outfit: ${before.color} -> ${after.color}`);
      if (!came || after.error || after.solid < 0.05) problems.push(`she does not come in the other outfit: ${after.error ?? 'no picture'}`);
      else if (change < 5) problems.push('she did not change her outfit');
      await win.webContents.capturePage();
      await wait(300);
      writeFileSync(join(job.sheets, 'overlay-changed.png'), (await win.webContents.capturePage()).toPNG());
    }
  }
  for (const p of [...new Set(problems)]) console.error(`  PROBLEM: ${p}`);
  finish(problems.length > 0 ? 1 : 0);
}

app.disableDomainBlockingFor3DAPIs(); // as in src/main/index.ts
app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 400,
    height: 600,
    show: false,
    frame: false,
    transparent: true,
    skipTaskbar: true,
    webPreferences: { preload: job.mode === 'overlay' ? join(job.app, 'preload', 'index.js') : join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, backgroundThrottling: false }
  });
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error') problems.push(`console: ${e.message}`);
    else if (e.level === 'warning') console.log(`  warning: ${e.message}`);
  });
  win.webContents.on('render-process-gone', (_e, d) => {
    console.error(`live2d check: the page died (${d.reason})`);
    finish(1);
  });

  if (job.mode === 'overlay') return void overlay(win);

  ipcMain.handle('check:start', () => ({
    mode: job.mode,
    part: job.part,
    parts: job.parts,
    files: modelFiles()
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
