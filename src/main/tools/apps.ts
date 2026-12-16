import { execFile, spawn as nodeSpawn } from 'node:child_process';
import { shell } from 'electron';
import type { ToolDef } from './registry';

export interface StartApp {
  name: string;
  appId: string;
}

export const APP_ALIASES: Record<string, readonly string[]> = {
  notepad: ['блокнот', 'windowsnotepad'],
  calculator: ['калькулятор', 'windowscalculator'],
  settings: ['параметры', 'windows.immersivecontrolpanel'],
  paint: ['paint', 'mspaint'],
  terminal: ['терминал', 'windowsterminal'],
  explorer: ['проводник', 'file explorer'],
  'task manager': ['диспетчер задач', 'taskmgr'],
  photos: ['фотографии', 'windows.photos'],
  camera: ['камера', 'windowscamera'],
};

export function normalizeAppName(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

const ALIAS_GROUPS: readonly (readonly string[])[] = Object.entries(APP_ALIASES).map(([key, values]) =>
  [key, ...values].map(normalizeAppName),
);

function commonPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/** Prefix and contains matching needs at least this many characters ('a' must not open a random app). */
const MIN_FUZZY_QUERY = 3;

export function findApp(query: string, apps: readonly StartApp[]): { match: StartApp } | { suggestions: string[] } {
  const q = normalizeAppName(query);
  if (!q) return { suggestions: [] };
  const entries = apps.map((app) => ({ app, name: normalizeAppName(app.name), id: normalizeAppName(app.appId) }));
  const first = (pred: (e: (typeof entries)[number]) => boolean) => entries.find(pred)?.app;

  let hit = first((e) => e.name === q);
  if (!hit) {
    const group = ALIAS_GROUPS.find((g) => g.includes(q));
    if (group) hit = first((e) => group.includes(e.name) || group.some((m) => e.id.includes(m)));
  }
  if (q.length >= MIN_FUZZY_QUERY) {
    hit ??= first((e) => e.name.startsWith(q));
    hit ??= first((e) => e.name.includes(q) || e.id.includes(q));
  }
  if (hit) return { match: hit };

  const suggestions = entries
    .map((e) => ({ name: e.app.name, score: commonPrefix(q, e.name) }))
    .filter((s) => s.score >= 1)
    .sort((a, b) => b.score - a.score) // stable: ties keep list order
    .slice(0, 3)
    .map((s) => s.name);
  return { suggestions };
}

/** Output of `Get-StartApps | ConvertTo-Json -Compress`: one object or an array. Throws on invalid JSON. */
export function parseStartApps(json: string): StartApp[] {
  const text = json.replace(/^\uFEFF/, '').trim();
  if (!text) return [];
  const data: unknown = JSON.parse(text);
  const list = Array.isArray(data) ? data : [data];
  const out: StartApp[] = [];
  for (const item of list) {
    if (item && typeof item === 'object') {
      const { Name, AppID } = item as Record<string, unknown>;
      if (typeof Name === 'string' && typeof AppID === 'string' && Name && AppID) out.push({ name: Name, appId: AppID });
    }
  }
  return out;
}

export interface AppLauncher {
  list(): Promise<StartApp[]>;
  launch(app: StartApp): Promise<void>;
}

interface ChildLike {
  unref(): void;
  on(event: 'error', cb: () => void): unknown;
}
export interface LauncherDeps {
  runPowerShell(): Promise<string>;
  openPath(path: string): Promise<string>;
  spawn(cmd: string, args: string[], opts: { detached: true; windowsHide: true; stdio: 'ignore' }): ChildLike;
  now(): number;
}

const LIST_TTL_MS = 10 * 60_000;
export const LIST_TIMEOUT_MS = 8_000;
// PowerShell 5.1 writes the console code page; force UTF-8 so Cyrillic names survive.
const LIST_COMMAND = '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress';

const defaultDeps: LauncherDeps = {
  runPowerShell: () =>
    new Promise((resolve, reject) => {
      execFile(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-Command', LIST_COMMAND],
        { timeout: LIST_TIMEOUT_MS, encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
        (err, stdout) => (err ? reject(err) : resolve(stdout)),
      );
    }),
  openPath: (p) => shell.openPath(p),
  spawn: (cmd, args, opts) => nodeSpawn(cmd, args, opts),
  now: () => Date.now(),
};

export function createAppLauncher(
  extraApps: Record<string, string>,
  log: (l: string) => void,
  deps: Partial<LauncherDeps> = {},
): AppLauncher {
  const d: LauncherDeps = { ...defaultDeps, ...deps };
  const extra: StartApp[] = Object.entries(extraApps).map(([name, path]) => ({ name, appId: path }));
  const extraIds = new Set(extra.map((a) => a.appId));
  let cache: { at: number; apps: StartApp[] } | null = null;
  let logged = false;

  return {
    async list() {
      if (cache && d.now() - cache.at < LIST_TTL_MS) return cache.apps;
      try {
        const apps = [...parseStartApps(await d.runPowerShell()), ...extra];
        cache = { at: d.now(), apps };
        return apps;
      } catch (e) {
        // a failure is not cached: the next call tries again
        if (!logged) {
          logged = true;
          log(`[apps] Get-StartApps failed: ${e instanceof Error ? e.message : String(e)}`);
        }
        return [...extra];
      }
    },
    async launch(app) {
      if (extraIds.has(app.appId)) {
        const err = await d.openPath(app.appId);
        if (err) throw new Error(err);
        return;
      }
      const child = d.spawn('explorer.exe', ['shell:AppsFolder\\' + app.appId], { detached: true, windowsHide: true, stdio: 'ignore' });
      child.on('error', () => {});
      child.unref();
    },
  };
}

export function openAppTool(launcher: AppLauncher): ToolDef {
  return {
    name: 'open_app',
    description:
      'Start a program installed on this PC from the Start menu, e.g. Notepad, Calculator, Steam (Russian: открой, запусти). Never for websites: use open_url.',
    params: {
      properties: { name: { type: 'string', minLength: 1, maxLength: 80, description: 'Program name as the user said it, e.g. "Notepad" or "блокнот"' } },
      required: ['name'],
    },
    async run(args, ctx) {
      const name = String(args.name);
      if (/[\\/:]/.test(name)) return { ok: false, text: 'Only app names from the Start menu.', followUp: true };
      const found = findApp(name, await launcher.list());
      if ('suggestions' in found) {
        const close = found.suggestions.length ? ` Close: ${found.suggestions.join(', ')}.` : '';
        return { ok: false, text: `No app called ${name}.${close} If it is a website, use open_url.`, followUp: true };
      }
      if (ctx.signal.aborted) return { ok: false, text: 'Cancelled.', followUp: false };
      await launcher.launch(found.match);
      return { ok: true, text: `Opened ${found.match.name}.`, followUp: false };
    },
  };
}
