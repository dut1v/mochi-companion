import { win32 } from 'node:path';
import type { AppPaths } from './app-paths';

export interface ConfigFs {
  exists(p: string): boolean;
  read(p: string): string;
  write(p: string, text: string): void;
  mkdir(p: string): void;
}

export type Seeded = 'existing' | 'migrated' | 'factory';

/**
 * Makes sure the user's settings.json and character.md exist in the data folder.
 * A file already there is never touched. The dev copy copies its project config/ files once
 * (they hold the developer's own settings); the installed program never looks at them and starts
 * from the factory files it ships. Copies are read + write, not copyFile: the source may be inside app.asar.
 */
export function ensureUserConfig(paths: AppPaths, fs: ConfigFs): { settings: Seeded; character: Seeded } {
  const projectConfig = win32.join(paths.appRoot, 'config');
  let madeDir = false;
  const seed = (target: string, project: string, factory: string): Seeded => {
    if (fs.exists(target)) return 'existing';
    const fromProject = !paths.packaged && fs.exists(project);
    const text = fs.read(fromProject ? project : factory);
    if (!madeDir) {
      fs.mkdir(paths.configDir);
      madeDir = true;
    }
    fs.write(target, text);
    return fromProject ? 'migrated' : 'factory';
  };
  // The user's own character starts as a copy of the default one: something to change rather than an empty page.
  const characterSource = win32.join(paths.personalitiesDir, 'tsundere.md');
  return {
    settings: seed(paths.settingsFile, win32.join(projectConfig, 'settings.json'), win32.join(projectConfig, 'settings.default.json')),
    character: seed(paths.characterFile, characterSource, characterSource)
  };
}
