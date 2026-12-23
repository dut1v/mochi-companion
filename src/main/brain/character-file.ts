import { win32 } from 'node:path';
import { parseCharacter, type CharacterSheet } from './character';

export interface CharacterFileDeps {
  read(path: string): string;
  mtime(path: string): number | null;
  onBroken(): void;
  log(line: string): void;
}

const FALLBACK: CharacterSheet = { name: 'Mochi', body: '' };

/** A character sheet, re-read only when its modification time changes; a broken edit keeps the last good sheet. */
export class CharacterFile {
  private sheet: CharacterSheet = FALLBACK;
  private seen: { mtime: number | null } | null = null;

  constructor(
    private readonly path: string,
    private readonly deps: CharacterFileDeps
  ) {}

  get(): CharacterSheet {
    let mtime: number | null = null;
    try {
      mtime = this.deps.mtime(this.path);
    } catch {
      mtime = null;
    }
    if (this.seen && this.seen.mtime === mtime) return this.sheet;
    this.seen = { mtime };
    try {
      this.sheet = parseCharacter(this.deps.read(this.path));
    } catch (err) {
      this.deps.log(`[brain] ${win32.basename(this.path)} is broken: ${err instanceof Error ? err.message : String(err)}`);
      this.deps.onBroken();
    }
    return this.sheet;
  }
}
