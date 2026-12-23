import { describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/ipc';
import type { DiaryView } from '../../shared/types';
import type { IpcLike } from '../settings/settings-ipc';
import { registerDiaryIpc } from './diary-ipc';

function setup(open: unknown | null = 'mine') {
  const handlers = new Map<string, (e: { sender: unknown }, ...a: unknown[]) => unknown>();
  const ipc: IpcLike = { handle: (ch, fn) => void handlers.set(ch, fn), on: vi.fn() };
  const view: DiaryView = { pages: [], waiting: null, persistent: true };
  const deps = { view: vi.fn(() => view), tear: vi.fn(async (): Promise<DiaryView | null> => view) };
  registerDiaryIpc(ipc, () => open, deps);
  return { view, deps, call: async (ch: string, sender: unknown, ...a: unknown[]) => handlers.get(ch)!({ sender }, ...a) };
}

describe('registerDiaryIpc', () => {
  it('shows the diary to its own window and tears out the page it names', async () => {
    const { call, view, deps } = setup();
    expect(await call(IPC.diaryGet, 'mine')).toBe(view);
    expect(await call(IPC.diaryTear, 'mine', '2026-12-22')).toBe(view);
    expect(deps.tear).toHaveBeenCalledWith('2026-12-22');
    deps.tear.mockResolvedValue(null);
    expect(await call(IPC.diaryTear, 'mine', '2026-12-22')).toBeNull();
  });

  it('refuses anything that is not a day', async () => {
    const { call, deps } = setup();
    for (const v of ['yesterday', '2026-12-22x', undefined, { day: '2026-12-22' }]) await expect(call(IPC.diaryTear, 'mine', v)).rejects.toThrow('no such page');
    expect(deps.tear).not.toHaveBeenCalled();
  });

  it('refuses any other sender, also when the window is closed', async () => {
    const { call, deps } = setup();
    await expect(call(IPC.diaryGet, 'other')).rejects.toThrow('not allowed');
    await expect(call(IPC.diaryTear, 'other', '2026-12-22')).rejects.toThrow('not allowed');
    await expect(setup(null).call(IPC.diaryGet, null)).rejects.toThrow('not allowed');
    expect(deps.tear).not.toHaveBeenCalled();
  });
});
