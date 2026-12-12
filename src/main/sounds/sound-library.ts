import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { EMOTIONS } from '../../shared/types';

export const SOUND_FOLDERS = [...EMOTIONS, 'nya'] as const;
export type SoundFolder = (typeof SOUND_FOLDERS)[number];
export const SOUND_EXTENSIONS = ['.wav', '.ogg', '.mp3'];
export const MAX_SOUND_BYTES = 2 * 1024 * 1024;

export interface SoundClip {
  name: string;
  data: Uint8Array;
  /** False for purring: the mouth stays closed. */
  mouth: boolean;
}
export type SoundLibrary = Map<SoundFolder, SoundClip[]>;

function loadFolder(dir: string, log: (line: string) => void): SoundClip[] {
  let names: string[];
  try {
    names = readdirSync(dir).sort();
  } catch {
    return [];
  }
  const clips: SoundClip[] = [];
  for (const name of names) {
    if (!SOUND_EXTENSIONS.includes(extname(name).toLowerCase())) continue;
    const path = join(dir, name);
    try {
      const stat = statSync(path);
      if (!stat.isFile()) continue;
      if (stat.size > MAX_SOUND_BYTES) {
        log(`sound skipped (over ${MAX_SOUND_BYTES} bytes): ${path}`);
        continue;
      }
      clips.push({ name, data: new Uint8Array(readFileSync(path)), mouth: !/purr/i.test(name) });
    } catch (err) {
      log(`sound skipped (${err instanceof Error ? err.message : String(err)}): ${path}`);
    }
  }
  return clips;
}

export function loadSoundLibrary(dir: string, log: (line: string) => void = () => {}): SoundLibrary {
  const library: SoundLibrary = new Map();
  for (const folder of SOUND_FOLDERS) library.set(folder, loadFolder(join(dir, folder), log));
  return library;
}
