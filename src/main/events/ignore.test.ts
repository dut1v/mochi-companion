import { describe, expect, it } from 'vitest';
import { isIgnored } from './ignore';

const rules = { apps: ['keepassxc.exe'], titleWords: ['InPrivate', 'Приватный просмотр', ''] };

describe('isIgnored', () => {
  it('apps match case-insensitively', () => expect(isIgnored('KeePassXC.exe', 'Vault', rules)).toBe(true));
  it('title words match case-insensitively', () => {
    expect(isIgnored('msedge.exe', 'Bank - [inprivate]', rules)).toBe(true);
    expect(isIgnored('firefox.exe', 'Приватный просмотр — Mozilla Firefox', rules)).toBe(true);
  });
  it('blank words never match everything', () => expect(isIgnored('Code.exe', 'main.ts', rules)).toBe(false));
});
