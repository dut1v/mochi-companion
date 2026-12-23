export const REBUILT_FLAG = '--mochi-rebuilt';
export const BUILD_TIMEOUT_MS = 180_000;
export const BUILD_OUTPUTS: readonly string[] = [
  'out/main/index.js',
  'out/preload/index.js',
  'out/preload/settings.js',
  'out/preload/outfits.js',
  'out/renderer/index.html',
  'out/renderer/settings.html',
  'out/renderer/outfits.html'
];
export const BUILD_SOURCES: readonly string[] = ['src', 'electron.vite.config.ts', 'package.json', 'vendor/cubism/public'];

export interface StatFs {
  mtime(path: string): number | null;
  /** Names inside a folder; null when the path is not a folder. */
  list(dir: string): string[] | null;
}

const join = (a: string, b: string): string => a.replace(/[\\/]+$/, '') + '/' + b;

export function newestMtime(root: string, entries: readonly string[], fs: StatFs): number {
  let newest = 0;
  const visit = (path: string): void => {
    const names = fs.list(path);
    if (names) {
      for (const n of names) visit(join(path, n));
      return;
    }
    if (path.endsWith('.test.ts')) return;
    const m = fs.mtime(path);
    if (m !== null && m > newest) newest = m;
  };
  for (const e of entries) visit(join(root, e));
  return newest;
}

export function isBuildStale(newestSource: number, outputs: (number | null)[]): boolean {
  if (outputs.some((o) => o === null)) return true;
  return Math.min(...(outputs as number[])) < newestSource;
}

export async function ensureFreshBuild(deps: {
  root: string;
  dev: boolean;
  rebuilt: boolean;
  fs: StatFs;
  build(): Promise<boolean>;
  relaunch(): void;
  log(l: string): void;
}): Promise<'fresh' | 'skipped' | 'relaunching' | 'failed'> {
  if (deps.dev) return 'skipped';
  const stale = isBuildStale(
    newestMtime(deps.root, BUILD_SOURCES, deps.fs),
    BUILD_OUTPUTS.map((o) => deps.fs.mtime(join(deps.root, o)))
  );
  if (deps.rebuilt) {
    if (stale) deps.log('[launch] build still looks stale after a rebuild');
    return 'skipped';
  }
  if (!stale) return 'fresh';
  deps.log('[launch] build is older than the sources, rebuilding');
  if (!(await deps.build())) return 'failed';
  deps.relaunch();
  return 'relaunching';
}
