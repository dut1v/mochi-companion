import { describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/ipc';
import type { OutfitsView } from '../../shared/types';
import type { IpcLike } from '../settings/settings-ipc';
import { registerOutfitsIpc } from './outfits-ipc';

function setup(open: unknown | null = 'mine') {
  const handlers = new Map<string, (e: { sender: unknown }, ...a: unknown[]) => unknown>();
  const ipc: IpcLike = { handle: (ch, fn) => void handlers.set(ch, fn), on: vi.fn() };
  const view: OutfitsView = { wearing: 'vest', outfits: [] };
  const deps = { view: vi.fn(() => view), wear: vi.fn((): string | null => null) };
  registerOutfitsIpc(ipc, () => open, deps);
  return { view, deps, call: async (ch: string, sender: unknown, ...a: unknown[]) => handlers.get(ch)!({ sender }, ...a) };
}

describe('registerOutfitsIpc', () => {
  it('shows her wardrobe to its own window', async () => {
    const { call, view } = setup();
    expect(await call(IPC.outfitsGet, 'mine')).toBe(view);
  });

  it('she puts on what was picked, and the window hears when she could not', async () => {
    const { call, deps } = setup();
    expect(await call(IPC.outfitsWear, 'mine', 'dress-night')).toBeNull();
    expect(deps.wear).toHaveBeenCalledWith('dress-night');
    deps.wear.mockReturnValue('Could not write the settings.');
    expect(await call(IPC.outfitsWear, 'mine', 'dress')).toBe('Could not write the settings.');
  });

  it('anything that is not an outfit is refused before it gets anywhere', async () => {
    const { call, deps } = setup();
    for (const v of ['kimono', undefined, { outfit: 'dress' }]) await expect(call(IPC.outfitsWear, 'mine', v)).rejects.toThrow('no such outfit');
    expect(deps.wear).not.toHaveBeenCalled();
  });

  it('refuses any other sender, also when the window is closed', async () => {
    const { call, deps } = setup();
    await expect(call(IPC.outfitsGet, 'other')).rejects.toThrow('not allowed');
    await expect(call(IPC.outfitsWear, 'other', 'dress')).rejects.toThrow('not allowed');
    await expect(setup(null).call(IPC.outfitsGet, null)).rejects.toThrow('not allowed');
    expect(deps.wear).not.toHaveBeenCalled();
  });
});
