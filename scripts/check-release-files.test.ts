import { describe, expect, it } from 'vitest';
import { checkReleaseFiles } from './check-release-files';

const ROOT = 'C:\\proj';
const CLEAN_SETTINGS = JSON.stringify({ userName: '', events: { ignoreFullscreenApps: [] } });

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
    const problems = checkReleaseFiles(ROOT, fs({ settings: JSON.stringify({ userName: 'dut1v', events: { ignoreFullscreenApps: [] } }) }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('userName');
  });
  it('fullscreen apps left in the factory settings', () => {
    const problems = checkReleaseFiles(ROOT, fs({ settings: JSON.stringify({ userName: '', events: { ignoreFullscreenApps: ['zen.exe'] } }) }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('ignoreFullscreenApps');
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
