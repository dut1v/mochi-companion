import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const read = (p: string): string => readFileSync(join(root, p), 'utf8');

/** The installer names its desktop shortcut after shortcutName, else productName. */
function installerShortcutName(): string {
  const yml = read('electron-builder.yml');
  const explicit = /^\s*shortcutName:\s*(.+)$/m.exec(yml)?.[1];
  const product = /^productName:\s*(.+)$/m.exec(yml)?.[1];
  return (explicit ?? product ?? '').trim().replace(/^['"]|['"]$/g, '');
}

function devShortcutFile(): string {
  return /Join-Path \$desktop '([^']+\.lnk)'/.exec(read('scripts/setup.ps1'))?.[1] ?? '';
}

describe('desktop shortcut names', () => {
  it('the developer copy and the installed program never share a desktop shortcut', () => {
    // Same name: installing overwrites the developer shortcut and uninstalling deletes it.
    expect(installerShortcutName()).toBe('Mochi');
    expect(devShortcutFile()).not.toBe('');
    expect(devShortcutFile().toLowerCase()).not.toBe(`${installerShortcutName()}.lnk`.toLowerCase());
  });

  it('setup.ps1 tells the developer the shortcut name it really made', () => {
    const name = devShortcutFile().replace(/\.lnk$/i, '');
    expect(read('scripts/setup.ps1')).toContain(`Start Mochi with the "${name}" shortcut on your desktop.`);
  });
});
