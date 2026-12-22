import { describe, expect, it } from 'vitest';
import { BUILD_OUTPUTS, BUILD_SOURCES, ensureFreshBuild, isBuildStale, newestMtime, type StatFs } from './build-check';

function fakeFs(files: Record<string, number>): StatFs {
  const norm = (p: string) => p.replace(/\\/g, '/');
  return {
    mtime: (p) => files[norm(p)] ?? null,
    list: (dir) => {
      const d = norm(dir).replace(/\/$/, '') + '/';
      const names = new Set<string>();
      for (const f of Object.keys(files)) {
        if (f.startsWith(d)) names.add(f.slice(d.length).split('/')[0]);
      }
      return names.size ? [...names] : null;
    }
  };
}

describe('newestMtime', () => {
  it('walks folders and skips tests', () => {
    const fs = fakeFs({
      '/r/src/a.ts': 10,
      '/r/src/deep/b.ts': 30,
      '/r/src/deep/b.test.ts': 99,
      '/r/package.json': 20
    });
    expect(newestMtime('/r', ['src', 'package.json', 'electron.vite.config.ts'], fs)).toBe(30);
  });
  it('new Live2D code means a new build; without it nothing changes', () => {
    const files = { '/r/src/a.ts': 10, '/r/package.json': 20 };
    expect(newestMtime('/r', BUILD_SOURCES, fakeFs(files))).toBe(20);
    expect(newestMtime('/r', BUILD_SOURCES, fakeFs({ ...files, '/r/vendor/cubism/public/cubism/framework.js': 50 }))).toBe(50);
  });
  it('is 0 when nothing exists', () => {
    expect(newestMtime('/r', ['src'], fakeFs({}))).toBe(0);
  });
});

describe('isBuildStale', () => {
  it('missing output, older output, fresh', () => {
    expect(isBuildStale(10, [20, null])).toBe(true);
    expect(isBuildStale(10, [20, 5])).toBe(true);
    expect(isBuildStale(10, [20, 10])).toBe(false);
    expect(isBuildStale(10, [20, 30])).toBe(false);
  });
});

function setup(opts: { sourceMtime: number; outMtime: number | null; dev?: boolean; rebuilt?: boolean; buildOk?: boolean }) {
  const files: Record<string, number> = { '/r/src/a.ts': opts.sourceMtime };
  if (opts.outMtime !== null) for (const o of BUILD_OUTPUTS) files['/r/' + o] = opts.outMtime;
  const log: string[] = [];
  const calls = { build: 0, relaunch: 0 };
  const deps = {
    root: '/r',
    dev: opts.dev ?? false,
    rebuilt: opts.rebuilt ?? false,
    fs: fakeFs(files),
    build: async () => {
      calls.build++;
      return opts.buildOk ?? true;
    },
    relaunch: () => {
      calls.relaunch++;
    },
    log: (l: string) => log.push(l)
  };
  return { deps, log, calls };
}

describe('ensureFreshBuild', () => {
  it('a fresh build is left alone', async () => {
    const { deps, calls } = setup({ sourceMtime: 10, outMtime: 20 });
    expect(await ensureFreshBuild(deps)).toBe('fresh');
    expect(calls).toEqual({ build: 0, relaunch: 0 });
  });

  it('a stale build is rebuilt once and relaunched', async () => {
    const { deps, calls, log } = setup({ sourceMtime: 20, outMtime: 10 });
    expect(await ensureFreshBuild(deps)).toBe('relaunching');
    expect(calls).toEqual({ build: 1, relaunch: 1 });
    expect(log).toEqual(['[launch] build is older than the sources, rebuilding']);
  });

  it('a missing build is rebuilt', async () => {
    const { deps, calls } = setup({ sourceMtime: 20, outMtime: null });
    expect(await ensureFreshBuild(deps)).toBe('relaunching');
    expect(calls.build).toBe(1);
  });

  it('a failed build keeps the old one running', async () => {
    const { deps, calls } = setup({ sourceMtime: 20, outMtime: 10, buildOk: false });
    expect(await ensureFreshBuild(deps)).toBe('failed');
    expect(calls).toEqual({ build: 1, relaunch: 0 });
  });

  it('never rebuilds twice in a row', async () => {
    const { deps, calls, log } = setup({ sourceMtime: 20, outMtime: 10, rebuilt: true });
    expect(await ensureFreshBuild(deps)).toBe('skipped');
    expect(calls).toEqual({ build: 0, relaunch: 0 });
    expect(log).toEqual(['[launch] build still looks stale after a rebuild']);
  });

  it('after a rebuild a fresh build logs nothing', async () => {
    const { deps, log } = setup({ sourceMtime: 10, outMtime: 20, rebuilt: true });
    expect(await ensureFreshBuild(deps)).toBe('skipped');
    expect(log).toEqual([]);
  });

  it('dev mode is skipped', async () => {
    const { deps, calls } = setup({ sourceMtime: 20, outMtime: 10, dev: true });
    expect(await ensureFreshBuild(deps)).toBe('skipped');
    expect(calls).toEqual({ build: 0, relaunch: 0 });
  });
});
