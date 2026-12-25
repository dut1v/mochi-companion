// Run before electron-builder (npm run dist): stops a build that would ship without one of her outfits or Live2D's code,
// with someone's name or apps in the factory settings, or without the license.
// Run: npx.cmd tsx scripts/check-release-files.ts
import { existsSync, readFileSync } from 'node:fs';
import { join, win32 } from 'node:path';
import { CUT_DIRS, LIVE2D_MODEL, cardFile, faceFile, lookFile, namedFiles } from '../src/main/overlay/live2d-files';
import { OUTFITS } from '../src/shared/outfits';
import { BUILT_IN, PERSONALITIES } from '../src/shared/personalities';

type FactorySettings = { userName?: unknown; quiet?: { ignoreFullscreenApps?: unknown; games?: unknown } };

function parseSettings(text: string): FactorySettings | null {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === 'object' && v !== null ? (v as FactorySettings) : null;
  } catch {
    return null;
  }
}

export function checkReleaseFiles(root: string, fs: { exists(p: string): boolean; read(p: string): string }): string[] {
  const at = (...parts: string[]) => win32.join(root, ...parts);
  const problems: string[] = [];

  const defaults = at('config', 'settings.default.json');
  if (!fs.exists(defaults)) {
    problems.push('config/settings.default.json is missing');
  } else {
    const s = parseSettings(fs.read(defaults));
    if (s === null) problems.push('config/settings.default.json is not valid JSON');
    if (s) {
      if (typeof s.userName === 'string' && s.userName !== '') {
        problems.push('config/settings.default.json: userName must be empty (every new user names themselves)');
      }
      for (const key of ['ignoreFullscreenApps', 'games'] as const) {
        const list = s.quiet?.[key];
        if (Array.isArray(list) && list.length > 0) {
          problems.push(`config/settings.default.json: quiet.${key} must be empty (those are your apps, not everyone's)`);
        }
      }
    }
  }

  for (const dir of Object.values(CUT_DIRS)) {
    const model = at(dir, LIVE2D_MODEL);
    if (!fs.exists(model)) {
      problems.push(`${dir} is missing: unpack the drawn Mochi there before building`);
      continue;
    }
    try {
      for (const file of namedFiles(fs.read(model))) {
        if (!fs.exists(at(dir, String(file)))) problems.push(`${dir}/${file} is missing: unpack the drawn Mochi there again`);
      }
    } catch (err) {
      problems.push(`${dir}/${LIVE2D_MODEL} cannot be read: ${(err as Error).message}`);
    }
  }
  for (const file of OUTFITS.flatMap((o) => [lookFile(o), cardFile(o)])) {
    if (file !== null && !fs.exists(at(file))) problems.push(`${file} is missing: her wardrobe needs it`);
  }
  for (const p of BUILT_IN) {
    const sheet = `config/personalities/${p}.md`;
    if (!fs.exists(at(sheet))) problems.push(`${sheet} is missing: she cannot be ${PERSONALITIES[p].name} without it`);
  }
  for (const face of BUILT_IN.map(faceFile)) {
    if (!fs.exists(at(face))) problems.push(`${face} is missing: the Personality page needs it`);
  }
  for (const file of [
    'public/cubism/live2dcubismcore.min.js',
    'public/cubism/framework.js',
    'licenses/Core/LICENSE.md',
    'licenses/Framework/LICENSE.md'
  ]) {
    if (!fs.exists(at('vendor', 'cubism', file))) problems.push(`vendor/cubism/${file} is missing: run npm run setup:cubism`);
  }
  if (!fs.exists(at('vendor', 'cubism', 'public', 'live2d-logo.png'))) {
    problems.push('vendor/cubism/public/live2d-logo.png is missing: take the logo from https://www.live2d.jp/en/brand/');
  }
  const licensePage = at('build', 'license.txt');
  if (!fs.exists(licensePage) || !fs.read(licensePage).includes('Live2D')) {
    problems.push('build/license.txt must say which parts belong to Live2D and are not MIT');
  }

  if (!fs.exists(at('LICENSE'))) problems.push('LICENSE is missing');
  if (!fs.exists(at('helper', 'requirements-cuda.txt'))) problems.push('helper/requirements-cuda.txt is missing');
  return problems;
}

if (require.main === module) {
  const root = join(__dirname, '..');
  const problems = checkReleaseFiles(root, { exists: existsSync, read: (p) => readFileSync(p, 'utf8') });
  for (const p of problems) console.error(`release check: ${p}`);
  if (problems.length > 0) process.exit(1);
  console.log('release check: ok');
}
