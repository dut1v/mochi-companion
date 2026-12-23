import { describe, expect, it, vi } from 'vitest';
import type { SettingsView } from '../../shared/types';
import { IPC } from '../../shared/ipc';
import { registerSettingsIpc, type IpcLike, type SettingsIpcDeps } from './settings-ipc';

type Fn = (e: { sender: unknown }, ...a: unknown[]) => unknown;

function setup(open: unknown | null = 'mine') {
  const handlers = new Map<string, Fn>();
  const listeners = new Map<string, Fn>();
  const ipc: IpcLike = {
    handle: (ch, fn) => void handlers.set(ch, fn),
    on: (ch, fn) => void listeners.set(ch, fn as Fn)
  };
  const view = { memory: { conversations: 1, facts: 2 } } as unknown as SettingsView;
  const deps = {
    view: vi.fn(() => view),
    save: vi.fn(() => ({ ok: true })),
    openCharacter: vi.fn(),
    clearMemory: vi.fn(async () => true),
    changeHotkey: vi.fn(() => true),
    restart: vi.fn(),
    runningApps: vi.fn(() => ['Code.exe']),
    openSetup: vi.fn(),
    faces: vi.fn(() => ({ kuudere: new Uint8Array([1]) })),
    pickProgram: vi.fn(async () => ({ name: 'Tool', path: 'C:\\Tool\\Tool.exe' }))
  } as unknown as SettingsIpcDeps & Record<string, ReturnType<typeof vi.fn>>;
  registerSettingsIpc(ipc, () => open, deps);
  const call = async (ch: string, sender: unknown, ...a: unknown[]) => handlers.get(ch)!({ sender }, ...a);
  const fire = (ch: string, sender: unknown) => listeners.get(ch)!({ sender });
  return { deps, view, call, fire };
}

describe('registerSettingsIpc', () => {
  it('answers its own window', async () => {
    const { deps, view, call } = setup();
    expect(await call(IPC.settingsGet, 'mine')).toBe(view);
    const input = { odd: 1 };
    await call(IPC.settingsSave, 'mine', input);
    expect(deps.save).toHaveBeenCalledWith(input);
  });

  it('refuses any other sender and changes nothing', async () => {
    const { deps, call, fire } = setup();
    await expect(call(IPC.settingsSave, 'other', {})).rejects.toThrow('not allowed');
    await expect(call(IPC.settingsGet, 'other')).rejects.toThrow('not allowed');
    await expect(call(IPC.settingsFaces, 'other')).rejects.toThrow('not allowed');
    expect(await call(IPC.settingsFaces, 'mine')).toEqual({ kuudere: new Uint8Array([1]) });
    await expect(call(IPC.settingsClearMemory, 'other', 'facts')).rejects.toThrow('not allowed');
    fire(IPC.settingsRestart, 'other');
    await expect(call(IPC.settingsChangeHotkey, 'other')).rejects.toThrow('not allowed');
    fire(IPC.settingsOpenCharacter, 'other');
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.clearMemory).not.toHaveBeenCalled();
    expect(deps.restart).not.toHaveBeenCalled();
    expect(deps.changeHotkey).not.toHaveBeenCalled();
    expect(deps.openCharacter).not.toHaveBeenCalled();
    fire(IPC.settingsRestart, 'mine');
    expect(deps.restart).toHaveBeenCalledOnce();
    expect(await call(IPC.settingsChangeHotkey, 'mine')).toBe(true);
  });

  it('refuses when no settings window is open', async () => {
    const { deps, call } = setup(null);
    await expect(call(IPC.settingsGet, null)).rejects.toThrow('not allowed');
    await expect(call(IPC.settingsSave, undefined, {})).rejects.toThrow('not allowed');
    expect(deps.save).not.toHaveBeenCalled();
  });

  it('clearMemory checks the kind and returns new counts or null', async () => {
    const { deps, view, call } = setup();
    await expect(call(IPC.settingsClearMemory, 'mine', 'reminders')).rejects.toThrow();
    expect(deps.clearMemory).not.toHaveBeenCalled();
    expect(await call(IPC.settingsClearMemory, 'mine', 'facts')).toBe(view.memory);
    expect(deps.clearMemory).toHaveBeenCalledWith('facts');
    expect(await call(IPC.settingsClearMemory, 'mine', 'diary')).toBe(view.memory);
    expect(deps.clearMemory).toHaveBeenCalledWith('diary');
    vi.mocked(deps.clearMemory).mockResolvedValueOnce(false);
    expect(await call(IPC.settingsClearMemory, 'mine', 'conversation')).toBeNull();
  });

  it('runningApps answers only its own window', async () => {
    const { call } = setup();
    expect(await call(IPC.settingsRunningApps, 'mine')).toEqual(['Code.exe']);
    await expect(call(IPC.settingsRunningApps, 'other')).rejects.toThrow('not allowed');
  });

  it('opens the downloads and picks a program only for its own window', async () => {
    const { deps, call, fire } = setup();
    fire(IPC.settingsOpenSetup, 'other');
    expect(deps.openSetup).not.toHaveBeenCalled();
    fire(IPC.settingsOpenSetup, 'mine');
    expect(deps.openSetup).toHaveBeenCalledOnce();
    expect(await call(IPC.settingsPickProgram, 'mine')).toEqual({ name: 'Tool', path: 'C:\\Tool\\Tool.exe' });
    await expect(call(IPC.settingsPickProgram, 'other')).rejects.toThrow('not allowed');
  });
});
