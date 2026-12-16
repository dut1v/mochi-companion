import { describe, expect, it } from 'vitest';
import { runningAppChoices } from './running-apps';

describe('runningAppChoices', () => {
  it('lists each app once, without Mochi and the Store host, sorted', () => {
    expect(
      runningAppChoices(['zen.exe', 'Code.exe', 'electron.exe', 'ZEN.exe', 'ApplicationFrameHost.exe', 'code.exe'], 'electron.exe')
    ).toEqual(['Code.exe', 'zen.exe']);
  });
});
