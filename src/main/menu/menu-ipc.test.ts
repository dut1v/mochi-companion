import { describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/ipc';
import type { MenuView } from '../../shared/types';
import type { IpcLike } from '../settings/settings-ipc';
import { registerMenuIpc } from './menu-ipc';

type Fn = (e: { sender: unknown }, ...a: unknown[]) => unknown;

function setup(open: unknown | null = 'mine') {
  const fns = new Map<string, Fn>();
  const ipc: IpcLike = { handle: (ch, fn) => void fns.set(ch, fn), on: (ch, fn) => void fns.set(ch, fn as Fn) };
  const view = { line: 'hm' } as MenuView;
  const deps = { view: vi.fn(() => view), run: vi.fn((): 'stay' | 'close' => 'stay'), show: vi.fn(), close: vi.fn() };
  registerMenuIpc(ipc, () => open, deps);
  return { deps, view, call: async (ch: string, sender: unknown, ...a: unknown[]) => fns.get(ch)!({ sender }, ...a) };
}

describe('registerMenuIpc', () => {
  it('a switch answers with the menu as it is now, a window closes it', async () => {
    const { deps, view, call } = setup();
    expect(await call(IPC.menuGet, 'mine')).toBe(view);
    expect(await call(IPC.menuDo, 'mine', { do: 'hide', on: true })).toBe(view);
    expect(deps.close).not.toHaveBeenCalled();
    deps.run.mockReturnValueOnce('close');
    expect(await call(IPC.menuDo, 'mine', { do: 'quit' })).toBeNull();
    expect(deps.close).toHaveBeenCalledOnce();
  });

  it('is shown as high as the page says, within reason', async () => {
    const { deps, call } = setup();
    await call(IPC.menuReady, 'mine', 512.4);
    expect(deps.show).toHaveBeenCalledWith(513);
    for (const bad of [0, -5, Number.NaN, 1e6, '500', undefined]) await call(IPC.menuReady, 'mine', bad);
    expect(deps.show).toHaveBeenCalledOnce();
    await call(IPC.menuClose, 'mine');
    expect(deps.close).toHaveBeenCalledOnce();
  });

  it('answers only its own open window', async () => {
    for (const { deps, call } of [setup(), setup(null)]) {
      await expect(call(IPC.menuGet, 'other')).rejects.toThrow('not allowed');
      await expect(call(IPC.menuDo, 'other', { do: 'quit' })).rejects.toThrow('not allowed');
      await call(IPC.menuReady, 'other', 500);
      await call(IPC.menuClose, 'other');
      for (const f of Object.values(deps)) expect(f).not.toHaveBeenCalled();
    }
  });
});
