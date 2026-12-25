import { readFileSync } from 'node:fs';
import { join, win32 } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CUT_DIRS, LOOKS_DIR, cardFile, faceFile, lookFile } from '../src/main/overlay/live2d-files';
import { OUTFITS } from '../src/shared/outfits';
import { BUILT_IN } from '../src/shared/personalities';
import { checkReleaseFiles } from './check-release-files';

const ROOT = 'C:\\proj';
// The real factory file: the check must read the keys where they actually live.
const CLEAN_SETTINGS = readFileSync(join(__dirname, '..', 'config', 'settings.default.json'), 'utf8');
const withChange = (change: (s: Record<string, Record<string, unknown>>) => void): string => {
  const s = JSON.parse(CLEAN_SETTINGS) as Record<string, Record<string, unknown>>;
  change(s);
  return JSON.stringify(s);
};

function fs(over: { missing?: string[]; settings?: string; license?: string; model?: string } = {}) {
  const files: Record<string, string> = {
    'config\\settings.default.json': over.settings ?? CLEAN_SETTINGS,
    LICENSE: 'MIT',
    'helper\\requirements-cuda.txt': 'nvidia-cublas-cu12',
    'models\\live2d\\mochi\\Mochi.model3.json': over.model ?? '{"FileReferences":{"Moc":"a.moc3","Textures":["textures/a.png"]}}',
    'models\\live2d\\mochi\\a.moc3': '',
    'models\\live2d\\mochi\\textures\\a.png': '',
    'vendor\\cubism\\public\\cubism\\live2dcubismcore.min.js': '',
    'vendor\\cubism\\public\\cubism\\framework.js': '',
    'vendor\\cubism\\public\\live2d-logo.png': '',
    'vendor\\cubism\\licenses\\Core\\LICENSE.md': 'terms',
    'vendor\\cubism\\licenses\\Framework\\LICENSE.md': 'terms',
    'build\\license.txt': over.license ?? 'MIT ... Live2D ...'
  };
  for (const dir of Object.values(CUT_DIRS).filter((d) => d !== CUT_DIRS.vest)) {
    files[win32.join(dir, 'Mochi.model3.json')] = '{"FileReferences":{"Moc":"b.moc3"}}';
    files[win32.join(dir, 'b.moc3')] = '';
  }
  for (const o of OUTFITS) for (const f of [lookFile(o), cardFile(o)]) if (f) files[f.replaceAll('/', '\\')] = '';
  for (const p of BUILT_IN) for (const f of [faceFile(p), `config/personalities/${p}.md`]) files[f.replaceAll('/', '\\')] = '';
  for (const m of over.missing ?? []) delete files[m];
  const rel = (p: string) => p.slice(ROOT.length + 1);
  return { exists: (p: string) => rel(p) in files, read: (p: string) => files[rel(p)]! };
}

describe('checkReleaseFiles', () => {
  it('a clean tree has no problems', () => {
    expect(checkReleaseFiles(ROOT, fs())).toEqual([]);
  });
  it('half of the drawn model', () => {
    expect(checkReleaseFiles(ROOT, fs({ missing: ['models\\live2d\\mochi\\textures\\a.png'] }))).toEqual([
      'models/live2d/mochi/textures/a.png is missing: unpack the drawn Mochi there again'
    ]);
  });
  it('every outfit has to be there, whole, and in the installer', () => {
    expect(checkReleaseFiles(ROOT, fs({ missing: ['models\\live2d\\mochi-dress\\Mochi.model3.json'] }))).toEqual([
      'models/live2d/mochi-dress is missing: unpack the drawn Mochi there before building'
    ]);
    expect(checkReleaseFiles(ROOT, fs({ missing: ['models\\live2d\\mochi-dress\\b.moc3'] }))).toEqual([
      'models/live2d/mochi-dress/b.moc3 is missing: unpack the drawn Mochi there again'
    ]);
    const builder = readFileSync(join(__dirname, '..', 'electron-builder.yml'), 'utf8').replaceAll('\r', '');
    for (const dir of [...Object.values(CUT_DIRS), LOOKS_DIR]) expect(builder).toContain(`  - from: ${dir}\n    to: ${dir}\n`);
  });
  it.each(['dress-night.png', 'cards\\dress-night.png', 'cards\\vest.png'])('a picture of an outfit is missing: %s', (file) => {
    expect(checkReleaseFiles(ROOT, fs({ missing: [`models\\live2d\\looks\\${file}`] }))).toEqual([
      `models/live2d/looks/${file.replace('\\', '/')} is missing: her wardrobe needs it`
    ]);
  });
  it('every personality has its sheet and its face, and the sheets are in the installer', () => {
    expect(checkReleaseFiles(ROOT, fs({ missing: ['config\\personalities\\kuudere.md', 'models\\live2d\\looks\\faces\\dandere.png'] }))).toEqual([
      'config/personalities/kuudere.md is missing: she cannot be Kuudere without it',
      'models/live2d/looks/faces/dandere.png is missing: the Personality page needs it'
    ]);
    expect(readFileSync(join(__dirname, '..', 'electron-builder.yml'), 'utf8')).toContain('  - config/personalities/*.md');
  });
  it('a drawn model that cannot be read', () => {
    for (const model of ['{', '{}']) {
      const problems = checkReleaseFiles(ROOT, fs({ model }));
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('Mochi.model3.json');
    }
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
  it('no drawn model', () => {
    expect(checkReleaseFiles(ROOT, fs({ missing: ['models\\live2d\\mochi\\Mochi.model3.json'] }))).toEqual([
      'models/live2d/mochi is missing: unpack the drawn Mochi there before building'
    ]);
  });
  it.each(['live2dcubismcore.min.js', 'framework.js'])('no Live2D code: %s', (file) => {
    expect(checkReleaseFiles(ROOT, fs({ missing: [`vendor\\cubism\\public\\cubism\\${file}`] }))).toEqual([
      `vendor/cubism/public/cubism/${file} is missing: run npm run setup:cubism`
    ]);
  });
  it('no Live2D logo for the About page', () => {
    expect(checkReleaseFiles(ROOT, fs({ missing: ['vendor\\cubism\\public\\live2d-logo.png'] }))).toEqual([
      'vendor/cubism/public/live2d-logo.png is missing: take the logo from https://www.live2d.jp/en/brand/'
    ]);
  });
  it.each(['Core', 'Framework'])("no Live2D license texts: %s", (part) => {
    expect(checkReleaseFiles(ROOT, fs({ missing: [`vendor\\cubism\\licenses\\${part}\\LICENSE.md`] }))).toEqual([
      `vendor/cubism/licenses/${part}/LICENSE.md is missing: run npm run setup:cubism`
    ]);
  });
  it('the installer must show whose the Live2D parts are', () => {
    const problem = ['build/license.txt must say which parts belong to Live2D and are not MIT'];
    expect(checkReleaseFiles(ROOT, fs({ license: 'MIT' }))).toEqual(problem);
    expect(checkReleaseFiles(ROOT, fs({ missing: ['build\\license.txt'] }))).toEqual(problem);
  });
  it('the license page starts with the whole MIT text and is plain ASCII', () => {
    const at = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8').replaceAll('\r', '');
    const page = at('build/license.txt');
    expect(page.startsWith(at('LICENSE').trim())).toBe(true);
    expect(page).toContain('Live2D');
    // eslint-disable-next-line no-control-regex
    expect(/^[\x00-\x7f]*$/.test(page)).toBe(true);
  });
  it('no CUDA requirements', () => {
    expect(checkReleaseFiles(ROOT, fs({ missing: ['helper\\requirements-cuda.txt'] }))).toEqual(['helper/requirements-cuda.txt is missing']);
  });
});
