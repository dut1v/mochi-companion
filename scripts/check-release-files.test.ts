import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkReleaseFiles } from './check-release-files';

const ROOT = 'C:\\proj';
// The real factory file: the check must read the keys where they actually live.
const CLEAN_SETTINGS = readFileSync(join(__dirname, '..', 'config', 'settings.default.json'), 'utf8');
const withChange = (change: (s: Record<string, Record<string, unknown>>) => void): string => {
  const s = JSON.parse(CLEAN_SETTINGS) as Record<string, Record<string, unknown>>;
  change(s);
  return JSON.stringify(s);
};

function fs(over: { missing?: string[]; settings?: string } = {}) {
  const files: Record<string, string> = {
    'models\\mochi.vrm': 'glTF',
    'config\\settings.default.json': over.settings ?? CLEAN_SETTINGS,
    LICENSE: 'MIT',
    'helper\\requirements-cuda.txt': 'nvidia-cublas-cu12'
  };
  for (const m of over.missing ?? []) delete files[m];
  const rel = (p: string) => p.slice(ROOT.length + 1);
  return { exists: (p: string) => rel(p) in files, read: (p: string) => files[rel(p)]! };
}

describe('checkReleaseFiles', () => {
  it('a clean tree has no problems', () => {
    expect(checkReleaseFiles(ROOT, fs())).toEqual([]);
  });
  it('no VRM model', () => {
    expect(checkReleaseFiles(ROOT, fs({ missing: ['models\\mochi.vrm'] }))).toEqual([
      'models/mochi.vrm is missing: put your VRM model there before building'
    ]);
  });
  it('a name left in the factory settings', () => {
    const problems = checkReleaseFiles(ROOT, fs({ settings: withChange((s) => ((s as Record<string, unknown>)['userName'] = 'someone')) }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('userName');
  });
  it('fullscreen apps left in the factory settings (quiet.ignoreFullscreenApps)', () => {
    const problems = checkReleaseFiles(ROOT, fs({ settings: withChange((s) => (s['quiet']!['ignoreFullscreenApps'] = ['zen.exe'])) }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('quiet.ignoreFullscreenApps');
  });
  it('games left in the factory settings (quiet.games)', () => {
    const problems = checkReleaseFiles(ROOT, fs({ settings: withChange((s) => (s['quiet']!['games'] = ['game.exe'])) }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('quiet.games');
  });
  it('unreadable factory settings', () => {
    expect(checkReleaseFiles(ROOT, fs({ settings: '{ not json' }))).toHaveLength(1);
    expect(checkReleaseFiles(ROOT, fs({ missing: ['config\\settings.default.json'] }))).toHaveLength(1);
  });
  it('no LICENSE', () => {
    expect(checkReleaseFiles(ROOT, fs({ missing: ['LICENSE'] }))).toEqual(['LICENSE is missing']);
  });
  it('no CUDA requirements', () => {
    expect(checkReleaseFiles(ROOT, fs({ missing: ['helper\\requirements-cuda.txt'] }))).toEqual(['helper/requirements-cuda.txt is missing']);
  });
});
