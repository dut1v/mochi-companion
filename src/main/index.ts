import { app, dialog, globalShortcut, ipcMain, Menu, nativeImage, powerMonitor, session, shell } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { IPC } from '../shared/ipc';
import { loadSettings } from '../shared/settings';
import { buildSystemPrompt } from './brain/character';
import { CharacterFile } from './brain/character-file';
import { createFileLog, teeConsole } from './file-log';
import { Conversation } from './brain/conversation';
import { TurnRunner } from './brain/turns';
import { registerBrainIpc } from './brain/brain-ipc';
import type { OllamaSettings } from '../shared/types';
import { createOllamaChat, ensureOllama, findOllamaExe, isModelLoaded, pingOllama, startOllamaServe, unloadModel, warmUpModel } from './brain/ollama';
import { WARDROBE } from '../shared/outfits';
import { registerOutfitsIpc } from './outfits/outfits-ipc';
import { outfitsHere, readCard, readFaces, readLive2dFiles } from './overlay/live2d-files';
import { createOverlayWindow } from './overlay/overlay-window';
import { hideOverlay, showOverlay } from './overlay/visibility';
import { createNoticeChannel } from './notice-channel';
import { createHelperClient } from './voice/helper-client';
import { findHelper, startHelper, type HelperHandle } from './voice/helper-process';
import { VoiceService } from './voice/voice-service';
import { hotkeyAction, registerVoiceHotkey } from './voice/hotkey';
import { loadSoundLibrary, SOUND_FOLDERS } from './sounds/sound-library';
import { SoundPicker } from './sounds/sound-picker';
import { isAllowedPermission } from './permissions';
import { HotkeyCapture, chooseStartupHotkey } from './voice/hotkey-capture';
import { saveSetting, saveSettings } from './settings-file';
import type { Personality } from '../shared/personalities';
import { createNotices } from './personality/notices';
import { createPersona, firstPersonality } from './personality/persona';
import type { Chattiness, HelperHealth, MemoryKind } from '../shared/types';
import { createWin32Probe } from './events/win32';
import { canDeliverReminder, createAssistant } from './assistant';
import { openMemoryStore } from './memory/memory-store';
import { createAppLauncher } from './tools/apps';
import { createKeyPresser } from './tools/media';
import { runNvidiaSmi } from './tools/status';
import { captureScreen } from './tools/screen';
import { createPresenceStore, PresenceTracker } from './events/presence-tracker';
import { Director } from './director/director';
import { LinePicker } from './events/event-lines';
import { EventSpeaker } from './events/event-speaker';
import { parseTouch, TouchWords } from './events/touch-words';
import { EventLoop, createLoadSampler } from './events/event-loop';
import { watchDownloads } from './events/downloads';
import { QuietMode } from './quiet/quiet-mode';
import { HealthWatcher } from './voice/health-watcher';
import { registerMenuIpc } from './menu/menu-ipc';
import { menuView, runCommand, type MenuActions } from './menu/menu-view';
import { createMenuWindow } from './menu/menu-window';
import { createTray } from './tray';
import { trayIconBitmap } from './tray-icon';
import { BUILD_TIMEOUT_MS, ensureFreshBuild, REBUILT_FLAG, type StatFs } from './launch/build-check';
import { createAutostart } from './launch/login-item';
import { resolveAppPaths, USER_DATA_DIR_NAME } from './app-paths';
import { ensureUserConfig, type ConfigFs } from './user-config';
import { SettingsService } from './settings/settings-service';
import { registerSettingsIpc } from './settings/settings-ipc';
import { createDiary, TICK_MS } from './diary/diary';
import { registerDiaryIpc } from './diary/diary-ipc';
import { createPageWindow } from './page-window';
import { runningAppChoices } from './settings/running-apps';
import { createSetupWindow } from './setup/setup-window';
import { OLLAMA_SITE_URL, registerSetupIpc } from './setup/setup-ipc';
import { needsSetup, SetupService } from './setup/setup-service';
import { createParts } from './setup/parts';
import { realInstalled, realPartDeps, realProbe } from './setup/setup-deps';
import type { SetupView } from '../shared/setup-types';

function describeHealth(h: HelperHealth | null): string {
  return h
    ? `[voice] helper: tts ${h.tts.ready ? 'ok' : h.tts.error ?? 'off'}, stt ${h.stt.ready ? `${h.stt.device}/${h.stt.model}` : h.stt.error ?? 'error'}`
    : '[voice] helper: not available';
}

/** `mayWarm` is asked at the moment the warm-up would run (quiet mode may have started meanwhile). */
function startOllamaInBackground(cfg: OllamaSettings, mayWarm: () => boolean, onWarmed?: () => void, onChecked?: () => void): void {
  const host = cfg.host;
  void ensureOllama({
    ping: () => pingOllama(host),
    startServe: () => startOllamaServe(spawn, undefined, findOllamaExe(process.env, existsSync))
  })
    .then(async (ok) => {
      console.log(`[ollama] ensureOllama: ${ok ? 'reachable' : 'NOT reachable'} at ${host}`);
      onChecked?.();
      if (!ok) return;
      if (!mayWarm()) {
        console.log('[ollama] warm-up skipped (quiet mode)');
        return;
      }
      // Load the model into memory now so the first reply is not a cold start. Never blocks or throws.
      const t0 = Date.now();
      const res = await warmUpModel(cfg);
      console.log(
        res.ok
          ? `[ollama] warm-up of ${cfg.model} done in ${Date.now() - t0} ms`
          : `[ollama] warm-up of ${cfg.model} ${res.skipped ? 'skipped (no model configured)' : `failed: ${res.error}`}`
      );
      onWarmed?.();
    })
    .catch((err) => console.error('[ollama] ensureOllama failed:', err));
}

/** Real file system for the build check: list() is null for a file or a missing path, [] for an empty folder. */
const realConfigFs: ConfigFs = {
  exists: (p) => existsSync(p),
  read: (p) => readFileSync(p, 'utf8'),
  write: (p, text) => writeFileSync(p, text, { encoding: 'utf8', flag: 'wx' }), // never overwrite a user file
  mkdir: (p) => mkdirSync(p, { recursive: true })
};

const realFs: StatFs = {
  mtime: (p) => {
    try {
      return statSync(p).mtimeMs;
    } catch {
      return null;
    }
  },
  list: (dir) => {
    try {
      return statSync(dir).isDirectory() ? readdirSync(dir) : null;
    } catch {
      return null;
    }
  }
};

/** With shell: true the child is cmd.exe: taskkill /T also stops npm and the bundler under it. */
function killTree(child: ChildProcess): void {
  if (child.pid === undefined) return;
  try {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
  } catch {
    child.kill();
  }
}

/** `npm run build` in the app folder, every output line in the log. Never rejects: a start error or a timeout is false. */
function runBuild(root: string): Promise<boolean> {
  return new Promise((resolve) => {
    let child: ChildProcess;
    try {
      child = spawn('npm.cmd', ['run', 'build'], { cwd: root, shell: true, windowsHide: true });
    } catch (err) {
      console.error('[build] could not start:', err instanceof Error ? err.message : err);
      resolve(false);
      return;
    }
    let settled = false;
    const finish = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => {
      console.error(`[build] no result after ${BUILD_TIMEOUT_MS / 1000} s, stopping it`);
      killTree(child);
      finish(false);
    }, BUILD_TIMEOUT_MS);
    for (const stream of [child.stdout, child.stderr]) {
      if (!stream) continue;
      let rest = '';
      stream.setEncoding('utf8');
      stream.on('data', (chunk: string) => {
        const lines = (rest + chunk).split(/\r?\n/);
        rest = lines.pop() ?? '';
        for (const line of lines) if (line.trim() !== '') console.log(`[build] ${line}`);
      });
      stream.on('end', () => {
        if (rest.trim() !== '') console.log(`[build] ${rest}`);
        rest = '';
      });
    }
    child.on('error', (err) => {
      console.error('[build] could not start:', err.message);
      finish(false);
    });
    child.on('close', (code) => {
      if (code !== 0) console.error(`[build] failed (exit code ${code})`);
      finish(code === 0);
    });
  });
}

type LaunchState = Awaited<ReturnType<typeof ensureFreshBuild>>;
const dev = Boolean(process.env['ELECTRON_RENDERER_URL']); // electron-vite dev: it builds and serves the renderer itself

// First of all: the data folder stays %APPDATA%\neko-companion for the dev copy and the installed program alike
// (the installer's product name "Mochi" would otherwise move it), so both keep her memory and share one lock.
app.setPath('userData', join(app.getPath('appData'), USER_DATA_DIR_NAME));
const paths = resolveAppPaths({
  packaged: app.isPackaged,
  appPath: app.getAppPath(),
  resourcesPath: process.resourcesPath,
  appData: app.getPath('appData'),
  localAppData: process.env['LOCALAPPDATA'] ?? join(app.getPath('home'), 'AppData', 'Local')
});

// Two Mochis would share one memory database, one hotkey and one overlay position: the second one quits at once.
// The first one gets a second-instance event and says she is already here (handler set up below).
const gotLock = app.requestSingleInstanceLock();
let launch: Promise<LaunchState> = Promise.resolve('skipped');
if (!gotLock) {
  console.log('[app] another Mochi is already running, quitting');
  app.quit();
} else {
  // Without a console window (shortcut launch) the log file is the only place to see what happened.
  teeConsole(createFileLog(join(app.getPath('userData'), 'logs')));
  // The shortcut runs the built out/: when the sources are newer it is rebuilt once and Mochi starts again.
  launch = ensureFreshBuild({
    root: app.getAppPath(),
    dev: dev || app.isPackaged, // the installed program never rebuilds itself
    rebuilt: process.argv.includes(REBUILT_FLAG),
    fs: realFs,
    build: () => runBuild(app.getAppPath()),
    relaunch: () => {
      app.relaunch({ args: [...process.argv.slice(1).filter((a) => a !== REBUILT_FLAG), REBUILT_FLAG] });
      app.exit(0);
    },
    log: (l) => console.log(l)
  }).catch((err: unknown): LaunchState => {
    console.error('[launch] build check failed:', err instanceof Error ? err.message : err);
    return 'skipped';
  });
}

// After two graphics crashes in a row Chromium denies the page WebGL until a restart: she would stay invisible.
app.disableDomainBlockingFor3DAPIs();

app.whenReady().then(async () => {
  if (!gotLock) return;
  const built = await launch;
  if (built === 'relaunching') return; // the new Mochi starts once this one has exited
  if (built === 'failed') console.warn('[launch] rebuild failed, running the old build');
  Menu.setApplicationMenu(null);
  const appStartedAt = Date.now(); // reminders due before this came due while the app was off
  try {
    const seeded = ensureUserConfig(paths, realConfigFs);
    console.log(`[config] settings: ${seeded.settings}, character: ${seeded.character}`);
  } catch (err) {
    console.error('[config] could not prepare the user files:', err instanceof Error ? err.message : err);
  }
  const root = paths.contentRoot;
  const settings = loadSettings(paths.settingsFile);
  const noModel = !settings.ollama.model;
  if (noModel) console.warn('[brain] ollama.model is empty in config/settings.json; chat will fail');
  // Config problems are shown in the bubble, but only once the renderer can show them.
  let rendererSeen = false;
  let characterBrokenPending = false;
  const postCharacterBroken = (): void => {
    if (!rendererSeen) {
      characterBrokenPending = true;
      return;
    }
    noticeChannel.post(say.characterBroken());
  };
  // Settings from before there were personalities: decided once, then it is the user's choice.
  const readText = (p: string): string | null => {
    try {
      return readFileSync(p, 'utf8');
    } catch {
      return null;
    }
  };
  const first = firstPersonality(readText(paths.settingsFile), readText(paths.characterFile));
  if (first) {
    settings.personality = first;
    try {
      saveSettings(paths.settingsFile, [{ path: ['personality'], value: first }]);
    } catch {
      console.warn('[config] could not save who she is');
    }
  }
  const sheets = new Map<Personality, CharacterFile>();
  const sheetOf = (p: Personality) => {
    let file = sheets.get(p);
    if (!file) {
      const own = p === 'own';
      file = new CharacterFile(own ? paths.characterFile : join(paths.personalitiesDir, `${p}.md`), {
        read: (path) => readFileSync(path, 'utf8'),
        mtime: own ? realFs.mtime : () => 0, // only the user's own file changes while she runs
        onBroken: own ? postCharacterBroken : () => {},
        log: (l) => console.error(l)
      });
      sheets.set(p, file);
    }
    return file.get();
  };
  const persona = createPersona({ current: () => settings.personality, sheet: sheetOf });
  const say = createNotices(persona.words);
  persona.sheet(); // detect a broken file at startup

  const settingsPath = paths.settingsFile;
  const log = (line: string): void => console.log(line);
  let muted = false;
  const silent = settings.voice.mode === 'silent'; // no sound at all; hearing still works
  let capture: HotkeyCapture | undefined;
  // Late-bound: the menu, the quiet-mode callbacks and the system prompt are built before the loop exists.
  let loop: EventLoop | undefined;
  let quiet: QuietMode | undefined;
  let notices: ReturnType<typeof createNoticeChannel> | undefined;

  // Every send from a timer, watcher or menu goes through here: the window may already be gone.
  const send = (channel: string, ...args: unknown[]): void => {
    if (win.isDestroyed() || win.webContents.isDestroyed()) return;
    win.webContents.send(channel, ...args);
  };
  // The menu and the settings window both end here, so the loop, the live settings and the window agree.
  const applyChattiness = (c: Chattiness): void => {
    loop?.setChattiness(c);
    settings.events.chattiness = c;
    notices?.post(say.chattiness(c));
  };
  const changeHotkey = (): void => {
    if (win.isDestroyed()) return;
    win.focus();
    setTimeout(() => capture?.start(), 0);
  };
  // No window until it is opened (menu or tray); opening it again brings the same one to the front.
  const pageWindow = {
    devUrl: process.env['ELECTRON_RENDERER_URL'],
    dir: join(__dirname, '../renderer'),
    icon: nativeImage.createFromBitmap(trayIconBitmap(32), { width: 32, height: 32 })
  };
  const settingsWindow = createPageWindow({
    ...pageWindow,
    page: 'settings.html',
    title: 'Mochi Settings',
    width: 780,
    height: 600,
    minWidth: 560,
    preload: join(__dirname, '../preload/settings.js')
  });
  const outfitsWindow = createPageWindow({
    ...pageWindow,
    page: 'outfits.html',
    title: 'Mochi Outfits',
    width: 1010,
    height: 680,
    minWidth: 400,
    preload: join(__dirname, '../preload/outfits.js')
  });
  const diaryWindow = createPageWindow({
    ...pageWindow,
    page: 'diary.html',
    title: "Mochi's Diary",
    width: 540,
    height: 740,
    minWidth: 380,
    preload: join(__dirname, '../preload/diary.js')
  });
  // First setup: downloads Ollama, her model and the voice parts into %LOCALAPPDATA%\Mochi.
  const canRestart = !dev; // electron-vite owns the dev run
  const setupState = (view: SetupView) => ({ view, canRestart });
  const setup: SetupService = new SetupService({
    probe: realProbe(paths.downloadsDir),
    installed: realInstalled(paths, settings.ollama.host),
    parts: createParts(realPartDeps(settings.ollama.host, log), {
      downloadsDir: paths.downloadsDir,
      helperDir: join(paths.contentRoot, 'helper')
    }),
    save: (changes) => {
      try {
        saveSettings(settingsPath, changes);
      } catch {
        log('[setup] settings: not saved');
        return;
      }
      // Her model takes effect at once (the chat reads it per reply); voice changes wait for the restart.
      const live = settings.ollama as unknown as Record<string, unknown>;
      for (const c of changes) if (c.path[0] === 'ollama' && c.path.length === 2) live[c.path[1]] = c.value;
    },
    onChange: (v) => {
      const wc = setupWindow.current()?.webContents;
      if (wc && !wc.isDestroyed()) wc.send(IPC.setupChanged, setupState(v));
    },
    log
  });
  const setupWindow = createSetupWindow({
    preload: join(__dirname, '../preload/setup.js'),
    devUrl: process.env['ELECTRON_RENDERER_URL'],
    file: join(__dirname, '../renderer/setup.html'),
    icon: nativeImage.createFromBitmap(trayIconBitmap(32), { width: 32, height: 32 }),
    onClose: () => setup.cancel() // the parts go on at the next Start
  });
  const menuActions: MenuActions = {
    setQuiet: (on) => quiet?.setManual(on, Date.now()),
    snooze: (on) => {
      loop?.snooze(on);
      notices?.post(say.snooze(on));
    },
    setChattiness: (c: Chattiness) => {
      if (c === (loop?.chattiness ?? settings.events.chattiness)) return;
      try {
        saveSetting(settingsPath, 'events', 'chattiness', c);
      } catch (err) {
        console.warn('[events] could not save chattiness:', err instanceof Error ? err.message : err);
      }
      applyChattiness(c);
    },
    setMuted: (on) => {
      muted = on;
      send(IPC.voiceMuted, muted);
    },
    open: (what) => {
      if (what === 'settings') settingsWindow.open();
      else if (what === 'outfits') outfitsWindow.open();
      else {
        diaryWindow.open();
        setTimeout(() => void diary.opened(), 1500); // she needs a moment to notice
      }
    },
    quit: () => app.quit()
  };
  // One menu for a right-click on her and for the tray icon.
  const menuWindow = createMenuWindow({
    preload: join(__dirname, '../preload/menu.js'),
    devUrl: process.env['ELECTRON_RENDERER_URL'],
    dir: join(__dirname, '../renderer'),
    onFailed: () =>
      Menu.buildFromTemplate([
        { label: 'Settings', click: () => menuActions.open('settings') },
        { label: 'Quit', click: () => menuActions.quit() }
      ]).popup(),
    log
  });
  registerMenuIpc(ipcMain, () => menuWindow.current()?.webContents ?? null, {
    view: () => {
      const until = loop?.silentUntil ?? null;
      return menuView({
        words: persona.words().menu,
        outfit: WARDROBE[settings.outfit].name,
        picture: readCard(paths.contentRoot, settings.outfit),
        newPage: diary.keeper.newPage,
        chattiness: loop?.chattiness ?? settings.events.chattiness,
        snoozedUntil: until === null ? null : new Date(until),
        quietReason: quiet?.reason ?? 'off',
        voiceEnabled: settings.voice.enabled,
        silent,
        muteLabel: settings.voice.mode === 'sounds' ? 'Mute sounds' : 'Mute voice',
        muted
      });
    },
    run: (command) => runCommand(command, menuActions),
    show: (height) => menuWindow.show(height),
    close: () => menuWindow.close()
  });
  const win = createOverlayWindow({
    preload: join(__dirname, '../preload/index.js'),
    statePath: join(app.getPath('userData'), 'window-state.json'),
    readBody: () => readLive2dFiles(paths.contentRoot, settings.outfit, log),
    openMenu: () => menuWindow.open()
  });
  // Only the overlay may use the microphone (audio only); every other permission is denied.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) =>
    callback(isAllowedPermission(permission, (details as { mediaTypes?: string[] }).mediaTypes, wc === win.webContents))
  );
  session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === 'media' && wc === win.webContents);
  // --- Stage 6: tools, memory, reminders ---
  const probe = createWin32Probe(log);
  const store = openMemoryStore(join(app.getPath('userData'), 'memory.sqlite'), log);
  const launcher = createAppLauncher(settings.tools.extraApps, log);
  void launcher.list().catch(() => {}); // warm the Start-menu list so the first "open X" is fast
  // The closures below run long after startup, so they may use the objects created further down.
  const assistant = createAssistant({
    settings,
    store,
    chat: createOllamaChat(settings.ollama),
    probe,
    lastOtherForeground: () => loop?.lastOtherForeground() ?? null,
    launcher,
    keys: createKeyPresser(log),
    open: (url) => shell.openExternal(url),
    capture: captureScreen,
    load: createLoadSampler(),
    nvidiaSmi: runNvidiaSmi,
    // Not runner.busy: it stays true until speech ends, and the exchange is recorded inside the turn.
    canSummarize: () => !(quiet?.active ?? false),
    canDeliver: () =>
      canDeliverReminder({
        busy: runner.busy,
        away: presence.away,
        notificationState: probe?.notificationState() ?? 0,
        quietAuto: (quiet?.active ?? false) && quiet?.reason === 'auto'
      }),
    deliver: (r, missedAt) => {
      const n = say.reminder(r, missedAt);
      quietMode.showForNotice(Date.now());
      noticeChannel.post(n);
      conversation.remember(`Reminder: ${r.text}`, { emotion: n.emotion, text: n.text });
    },
    now: () => Date.now(),
    setTimer: (ms, cb) => {
      const t = setTimeout(cb, ms);
      return () => clearTimeout(t);
    },
    log
  });
  app.on('will-quit', () => {
    assistant.close();
    store.close();
  });
  const conversation = new Conversation({
    chat: createOllamaChat(settings.ollama),
    systemPrompt: () =>
      buildSystemPrompt(persona.sheet(), {
        userName: settings.userName,
        now: new Date(),
        activity: loop?.activity() ?? null,
        ...assistant.keeper.promptMemory(),
        tools: assistant.registry !== null,
        onIt: persona.words().onIt
      }),
    tools: assistant.registry ?? undefined,
    onExchange: (u, a, t) => {
      diary.counter.chat();
      assistant.keeper.record(u, a, t);
    },
    renew: () => assistant.keeper.chatFor(persona.key(), persona.hello()),
    log
  });
  conversation.refresh(); // the chat from last time, if she is still who she was in it
  // Quiet mode with no peek: models stay unloaded (startup warm-up and Whisper must not undo the unload).
  const quietHidden = (): boolean => quiet !== undefined && quiet.active && !quiet.peeking;
  // Quiet mode may have started while the warm-up was in flight: the model it loaded must not stay in memory.
  startOllamaInBackground(
    settings.ollama,
    () => !quietHidden(),
    () => {
      if (!quietHidden()) return;
      void unloadModel(settings.ollama).catch(() => false);
      console.log('[quiet] model unloaded after startup warm-up');
    },
    // Once Ollama had its chance to start: something she needs is missing → the setup window opens by itself.
    () => {
      void realInstalled(paths, settings.ollama.host)()
        .then((installed) => {
          const helperFound = findHelper(paths, existsSync) !== null;
          if (!needsSetup(installed, { model: settings.ollama.model, voiceEnabled: settings.voice.enabled }, helperFound)) return;
          log('[setup] parts are missing: opening the setup window');
          setupWindow.open();
        })
        .catch(() => log('[setup] could not check the installed parts'));
    }
  );

  const noticeChannel = createNoticeChannel((n) => send(IPC.notice, n));
  notices = noticeChannel;
  ipcMain.on(IPC.rendererReady, () => noticeChannel.setReady(true));
  win.webContents.on('did-start-loading', () => noticeChannel.setReady(false));
  ipcMain.on(IPC.listenTrouble, (e, what: unknown) => {
    if (e.sender !== win.webContents) return;
    if (what === 'mic') noticeChannel.post(say.mic());
    else if (what === 'heardNothing') noticeChannel.post(say.heardNothing());
  });
  ipcMain.handle(IPC.voiceConfig, () => ({
    enabled: settings.voice.enabled,
    volume: settings.voice.volume,
    silenceMs: settings.voice.silenceMs
  }));

  const helperClient = createHelperClient(`http://127.0.0.1:${settings.voice.port}`);
  const voice = new VoiceService(helperClient, settings.voice);
  let sounds: SoundPicker | undefined;
  if (settings.voice.enabled && settings.voice.mode === 'sounds') {
    const library = loadSoundLibrary(join(root, 'resources', 'sounds'), (line) => console.log(line));
    console.log(`[sounds] loaded: ${SOUND_FOLDERS.map((f) => `${f} ${library.get(f)?.length ?? 0}`).join(', ')}`);
    sounds = new SoundPicker(library);
  }
  const runner = registerBrainIpc(
    win,
    (emit) => new TurnRunner({ conversation, voice, notices: say, sounds, isMuted: () => muted || silent, emit, log })
  );

  // --- Stage 5: events, director, quiet mode ---
  const presence = new PresenceTracker({
    longSessionHours: settings.events.longSessionHours,
    store: createPresenceStore(join(app.getPath('userData'), 'presence.json'), log)
  });
  const picker = new LinePicker(() => persona.words().events);
  const speaker = new EventSpeaker({ runner, modelLoaded: () => isModelLoaded(settings.ollama),
    canStart: () => !(quiet?.active ?? false),
    picker,
    log
  });
  // A failure (false) or an error is one log line: no notice, no throw, no retry.
  const background = (what: string, p: Promise<boolean>, hint = ''): void => {
    p.then((ok) => {
      if (!ok) log(`[quiet] ${what} failed${hint}`);
    }).catch((err: unknown) => log(`[quiet] ${what} failed: ${err instanceof Error ? err.message : String(err)}`));
  };
  const loadModels = (): void => {
    void warmUpModel(settings.ollama).then((r) => {
      if (!r.ok && !r.skipped) log(`[quiet] model warm-up failed: ${r.error}`);
    });
    if (settings.voice.enabled) background('whisper load', helperClient.sttLoad(), ' (helper unavailable?)');
  };
  const quietMode = new QuietMode(
    {
      interrupt: () => runner.interrupt(),
      hide: () => {
        send(IPC.quietInterrupt);
        hideOverlay(win);
      },
      show: (peek) => {
        showOverlay(win, peek);
        menuWindow.raise();
      },
      unloadModels: () => {
        diary.keeper.pause(); // a page in the middle would load the model again
        background('model unload', unloadModel(settings.ollama));
        if (settings.voice.enabled) background('whisper unload', helperClient.sttUnload(), ' (helper unavailable?)');
      },
      loadModels,
      wake: loadModels,
      ended: (ms) => loop?.quietEnded(ms),
      log
    },
    settings.quiet // live: a change from the settings window counts at the next sample
  );
  quiet = quietMode;
  // Her secret diary: the program counts the day's facts, she writes the page once the day is over.
  const talkSwitches = (): boolean => settings.events.enabled && !eventLoop.snoozed && !quietMode.active && !runner.busy;
  const diaryChanged = (): void => {
    const wc = diaryWindow.current()?.webContents;
    if (wc && !wc.isDestroyed()) wc.send(IPC.diaryChanged);
  };
  const diary = createDiary({
    path: join(app.getPath('userData'), 'diary.json'),
    chat: createOllamaChat(settings.ollama),
    games: () => settings.quiet.games,
    programOf: (pid) => probe?.programOf(pid) ?? null,
    date: () => new Date(),
    idle: () => !quietMode.active && !runner.busy && Date.now() - runner.lastUserTurnAt > 60_000,
    modelLoaded: () => isModelLoaded(settings.ollama),
    mayTalk: talkSwitches,
    speak: (e) => speaker.speak(e),
    voice: () => persona.words().diary,
    onPage: diaryChanged,
    log
  });
  const diaryTimer = setInterval(() => void diary.tick(), TICK_MS);
  app.on('will-quit', () => {
    clearInterval(diaryTimer);
    diary.close();
  });
  let dozing = false;
  const eventLoop = new EventLoop({
    probe,
    idleMs: () => powerMonitor.getSystemIdleTime() * 1000,
    load: createLoadSampler(),
    now: () => Date.now(),
    date: () => new Date(),
    selfPid: process.pid,
    events: settings.events,
    quietSettings: settings.quiet,
    presence,
    director: new Director(),
    speaker,
    quiet: quietMode,
    runner,
    setDozing: (on) => {
      dozing = on;
      send(IPC.doze, on);
    },
    watch: (s) => diary.counter.sample(s),
    log
  });
  loop = eventLoop;
  // Nothing may be spoken or sent before the renderer has subscribed: start on the first rendererReady
  // (a reload sends it again: only the doze state is re-sent then).
  let loopStarted = false;
  ipcMain.on(IPC.rendererReady, (e) => {
    if (e.sender !== win.webContents) return;
    if (dozing) send(IPC.doze, true);
    if (loopStarted) return;
    loopStarted = true;
    rendererSeen = true;
    if (characterBrokenPending) noticeChannel.post(say.characterBroken());
    characterBrokenPending = false;
    if (noModel) noticeChannel.post(say.noModel());
    if (built === 'failed') noticeChannel.post(say.oldBuild());
    eventLoop.start();
    assistant.scheduler.start(appStartedAt);
    if (!store.persistent) noticeChannel.post(say.memoryBroken()); // reminders and memory will not survive a restart
  });
  app.on('will-quit', () => eventLoop.stop());
  // Windows can demote her below a normal window although she is still WS_EX_TOPMOST: re-assert only after detecting it
  // (an unconditional re-top would cover her own context menu). Nothing happens while she is hidden.
  if (probe) {
    let lastRetopLog = 0;
    const retop = setInterval(() => {
      if (win.isDestroyed() || !win.isVisible() || menuWindow.current()) return;
      const hwnd = win.getNativeWindowHandle().readBigUInt64LE(0);
      if (!probe.isBuried(hwnd)) return;
      probe.raiseTopmost(hwnd);
      const t = Date.now();
      if (t - lastRetopLog >= 60_000) {
        lastRetopLog = t;
        log('[overlay] raised back on top');
      }
    }, 1500);
    app.on('will-quit', () => clearInterval(retop));
  }
  // Only her own window may say "I'm free" (the bubble hid and nothing is going on).
  ipcMain.on(IPC.overlayIdle, (e) => {
    if (e.sender !== win.webContents) return;
    quietMode.rendererIdle(Date.now());
  });
  // --- Stage 8: words for touches (the body has already reacted in the renderer) ---
  // Same switches as PC-event comments (live settings object, chattiness, snooze, quiet mode, a running turn),
  // but touches have their own pause and never go through the director. The log has kind, place, count, verdict only.
  const touchWords = new TouchWords();
  ipcMain.on(IPC.touch, (e, raw) => {
    if (e.sender !== win.webContents) return;
    const t = parseTouch(raw);
    if (!t) return;
    if (t.kind === 'pet') diary.counter.pet();
    else diary.counter.poke();
    const verdict = touchWords.consider(Date.now(), {
      enabled: settings.events.enabled,
      chattiness: eventLoop.chattiness,
      snoozed: eventLoop.snoozed,
      quiet: quietMode.active,
      busy: runner.busy
    });
    log(`[touch] ${t.kind === 'poke' ? `poke ${t.where} ${t.count}` : 'pet'}: ${verdict}`);
    if (verdict !== 'speak') return;
    speaker.speak(t).catch((err: unknown) => {
      log(`[touch] speak failed: ${err instanceof Error ? err.message : String(err)}`);
    });
  });
  const downloads = watchDownloads(app.getPath('downloads'), (file) => {
      if (!loopStarted) return; // not spoken into a renderer that is not ready yet
      eventLoop.emit({ kind: 'download-done', file });
    },
    log
  );
  app.on('will-quit', () => downloads.close());
  try {
    const tray = createTray(() => menuWindow.open());
    app.on('will-quit', () => tray.destroy());
  } catch (err) {
    console.warn('[tray] could not create the tray icon:', err instanceof Error ? err.message : err);
  }
  // A second launch (the shortcut clicked again) quits at once: she shows up, even in quiet mode, and says so.
  app.on('second-instance', () => {
    quietMode.showForNotice(Date.now());
    noticeChannel.post(say.alreadyHere());
  });

  // --- Stage 7: the settings window ---
  const settingsService = new SettingsService({
    settings,
    save: (changes) => saveSettings(settingsPath, changes),
    autostart: createAutostart(app, process.execPath, app.isPackaged ? null : app.getAppPath()),
    apply: {
      chattiness: applyChattiness, // the file is already written by the service
      outfit: () => {
        diary.counter.outfit(WARDROBE[settings.outfit].name);
        if (!win.isDestroyed()) win.webContents.reload(); // the overlay asks for her files when it loads
      },
      personality: () => {
        runner.interrupt(); // whoever she was does not finish the sentence
        conversation.refresh();
        noticeChannel.post(persona.hello());
      }
    },
    log
  });
  const forgetTexts = (kind: MemoryKind): { message: string; detail: string } => {
    const { facts } = store.counts();
    switch (kind) {
      case 'conversation':
        return {
          message: 'Forget all your conversations with Mochi?',
          detail: "She won't remember what you talked about. Facts about you stay. This can't be undone."
        };
      case 'facts':
        return {
          message: 'Forget everything Mochi knows about you?',
          detail: `All ${facts} ${facts === 1 ? 'fact' : 'facts'} will be deleted. This can't be undone.`
        };
      case 'diary':
        return {
          message: "Burn Mochi's diary?",
          detail: "Every page and everything counted for the next ones will be deleted. This can't be undone."
        };
    }
  };
  const forgetQuestion = (kind: MemoryKind): Electron.MessageBoxOptions => ({
    type: 'warning',
    buttons: ['Forget', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    ...forgetTexts(kind)
  });
  registerSetupIpc(ipcMain, () => setupWindow.current()?.webContents ?? null, {
    view: () => setupState(setup.view()),
    check: async () => setupState(await setup.check()),
    setChoice: (c) => setupState(setup.setChoice(c)),
    start: () => void setup.start().catch(() => log('[setup] the run stopped unexpectedly')),
    cancel: () => setup.cancel(),
    restart: () => {
      if (!canRestart) return;
      log('[app] restarting after setup');
      app.relaunch({ args: process.argv.slice(1).filter((a) => a !== REBUILT_FLAG) });
      app.quit(); // not exit: will-quit closes the database and stops the helper
    },
    openOllamaSite: () => void shell.openExternal(OLLAMA_SITE_URL)
  });
  registerSettingsIpc(ipcMain, () => settingsWindow.current()?.webContents ?? null, {
    view: () => ({
      form: settingsService.form(),
      voice: settings.voice.enabled,
      hotkey: capture?.current ?? null,
      memory: { ...store.counts(), pages: diary.keeper.view().pages.length, persistent: store.persistent },
      canRestart: !dev
    }),
    save: (input) => settingsService.save(input),
    faces: () => readFaces(paths.contentRoot),
    openCharacter: () => {
      void shell.openPath(paths.characterFile).then((err) => {
        if (err) log(`[settings] could not open the character file: ${err}`);
      });
    },
    clearMemory: async (kind) => {
      const parent = settingsWindow.current();
      const question = forgetQuestion(kind);
      const { response } = parent ? await dialog.showMessageBox(parent, question) : await dialog.showMessageBox(question);
      if (response !== 0) return false;
      if (kind === 'conversation') {
        runner.interrupt();
        conversation.clearHistory();
        assistant.keeper.clearConversation();
        log('[memory] conversation cleared');
      } else if (kind === 'diary') {
        diary.keeper.clear();
        diaryChanged();
        log('[diary] cleared');
      } else {
        store.clearFacts();
        log('[memory] facts cleared');
      }
      return true;
    },
    // Her own window takes the key press: not while she is hidden.
    changeHotkey: () => {
      if (!settings.voice.enabled || quietHidden()) return false;
      changeHotkey();
      return true;
    },
    restart: () => {
      if (dev) return; // electron-vite owns the dev run; the window hides the button there
      log('[app] restarting from the settings window');
      app.relaunch({ args: process.argv.slice(1).filter((a) => a !== REBUILT_FLAG) });
      app.quit(); // not exit: will-quit closes the database and stops the helper
    },
    runningApps: () => runningAppChoices(probe?.windowApps() ?? [], basename(process.execPath)),
    pickProgram: async () => {
      const options: Electron.OpenDialogOptions = {
        title: 'An app she can open',
        properties: ['openFile', 'dontAddToRecent'],
        filters: [{ name: 'Apps and shortcuts', extensions: ['exe', 'lnk'] }]
      };
      const parent = settingsWindow.current();
      const { filePaths } = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
      const path = filePaths[0];
      return path ? { name: basename(path, extname(path)).slice(0, 40), path } : null;
    },
    openSetup: () => setupWindow.open()
  });

  registerOutfitsIpc(ipcMain, () => outfitsWindow.current()?.webContents ?? null, {
    view: () => ({
      wearing: settings.outfit,
      outfits: outfitsHere(paths.contentRoot).map((id) => ({ id, name: WARDROBE[id].name, picture: readCard(paths.contentRoot, id) }))
    }),
    wear: (outfit) => {
      const saved = settingsService.save({ outfit });
      return saved.ok ? null : (saved.message ?? 'She could not change.');
    }
  });

  registerDiaryIpc(ipcMain, () => diaryWindow.current()?.webContents ?? null, {
    view: () => diary.keeper.read(),
    tear: async (day) => {
      const question: Electron.MessageBoxOptions = {
        type: 'warning',
        buttons: ['Tear it out', 'Keep it'],
        defaultId: 1,
        cancelId: 1,
        message: 'Tear this page out of her diary?',
        detail: "She will not write it again. This can't be undone."
      };
      const parent = diaryWindow.current();
      const { response } = parent ? await dialog.showMessageBox(parent, question) : await dialog.showMessageBox(question);
      return response === 0 ? diary.keeper.tear(day) : null;
    }
  });

  if (settings.voice.enabled) {
    const register = (acc: string): boolean =>
      registerVoiceHotkey(acc, () => {
        // Order matters: a key press counts as user activity, then quiet mode may show her, then listen.
        loop?.userActive();
        quiet?.hotkey(Date.now());
        const action = hotkeyAction(voice.status, voice.sttReady);
        if (action === 'listen') send(IPC.voiceHotkey);
        else if (action === 'waking') noticeChannel.post(say.earsWaking());
        else if (action === 'no-ears') noticeChannel.post(say.noEars());
      });
    const startup = chooseStartupHotkey(settings.voice.hotkey, register, say);
    console.log(
      startup.hotkey ? `[voice] hotkey ${startup.hotkey} registered` : `[voice] hotkey ${settings.voice.hotkey} NOT registered (taken)`
    );
    if (startup.notice) noticeChannel.post(startup.notice);
    capture = new HotkeyCapture(
      {
        register,
        unregister: (acc) => globalShortcut.unregister(acc),
        save: (acc) => {
          saveSetting(settingsPath, 'voice', 'hotkey', acc);
          settings.voice.hotkey = acc;
        },
        notices: say,
        notify: (n) => noticeChannel.post(n),
        setTimer: (ms, cb) => {
          const t = setTimeout(cb, ms);
          return () => clearTimeout(t);
        },
        log: (line) => console.warn(line)
      },
      startup.hotkey
    );
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || !capture?.active) return;
      if (capture.key(input)) event.preventDefault();
    });
    win.on('blur', () => capture?.cancel());
    app.on('will-quit', () => globalShortcut.unregisterAll());
    // Not installed (first setup not done yet): no helper; the hotkey then says she has no ears.
    const helperLoc = findHelper(paths, existsSync);
    if (!helperLoc) log('[voice] voice helper is not installed (Settings > Downloads installs it)');
    const helper: HelperHandle = helperLoc
      ? startHelper(settings.voice, helperLoc, helperClient)
      : { ready: Promise.resolve(null), stop: () => {} };
    app.on('will-quit', () => helper.stop());
    let shownNoEars = false;
    const health = new HealthWatcher({
      ping: () => helperClient.health(),
      onChange: (h) => {
        const was = voice.sttReady;
        voice.setHealth(h);
        console.log(describeHealth(h));
        // The helper came up while she is hidden: it loads Whisper itself, so unload it again.
        if (!was && voice.sttReady && quietHidden()) background('whisper unload', helperClient.sttUnload(), ' (helper unavailable?)');
        if (!was && voice.sttReady && shownNoEars) {
          shownNoEars = false;
          noticeChannel.post(say.earsReady(capture?.current ?? null));
        }
      },
      setTimer: (ms, cb) => {
        const t = setTimeout(cb, ms);
        return () => clearTimeout(t);
      },
      log
    });
    app.on('will-quit', () => health.stop());
    void helper.ready
      .catch(() => null)
      .then((h) => {
        voice.setHealth(h);
        console.log(describeHealth(h));
        if (quietHidden()) background('whisper unload', helperClient.sttUnload(), ' (helper unavailable?)');
        const trouble = voice.startupTrouble();
        if (trouble) {
          shownNoEars = trouble === 'noEars';
          noticeChannel.post(say[trouble]());
        }
        // Started exactly once, after ready settled: a second start() while a ping is in flight would double the chain.
        health.start(h);
      })
      .catch((err: unknown) => log(`[voice] helper startup handling failed: ${err instanceof Error ? err.message : String(err)}`));
  }

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'));
  }
});

app.on('window-all-closed', () => app.quit());
