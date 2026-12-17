import { describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/ipc';
import { OLLAMA_SITE_URL, registerSetupIpc, type SetupIpcActions } from './setup-ipc';
import type { IpcLike } from '../settings/settings-ipc';

type Fn = (e: { sender: unknown }, ...a: unknown[]) => unknown;

function setup() {
  const handlers = new Map<string, Fn>();
  const listeners = new Map<string, Fn>();
  const ipc: IpcLike = { handle: (ch, fn) => void handlers.set(ch, fn), on: (ch, fn) => void listeners.set(ch, fn as Fn) };
  const state = { view: {}, canRestart: true };
  const actions = {
    view: vi.fn(() => state),
    check: vi.fn(async () => state),
    setChoice: vi.fn(() => state),
    start: vi.fn(),
    cancel: vi.fn(),
    restart: vi.fn(),
    openOllamaSite: vi.fn()
  } as unknown as SetupIpcActions & Record<string, ReturnType<typeof vi.fn>>;
  registerSetupIpc(ipc, () => 'mine', actions);
  const call = async (ch: string, sender: unknown, ...a: unknown[]) => handlers.get(ch)!({ sender }, ...a);
  const fire = (ch: string, sender: unknown, ...a: unknown[]) => listeners.get(ch)!({ sender }, ...a);
  const calledOnly = (name: string) =>
    Object.entries(actions).forEach(([k, fn]) => expect(fn, k).toHaveBeenCalledTimes(k === name ? 1 : 0));
  return { actions, state, call, fire, calledOnly };
}

describe('registerSetupIpc', () => {
  it('the site link is the official Ollama download page', () => {
    expect(OLLAMA_SITE_URL).toBe('https://ollama.com/download');
  });

  it('another sender gets nothing and triggers nothing', async () => {
    const { call, fire, actions } = setup();
    await expect(call(IPC.setupView, 'other')).rejects.toThrow();
    await expect(call(IPC.setupCheck, 'other')).rejects.toThrow();
    await expect(call(IPC.setupChoice, 'other', { chatModel: 'big', voice: true })).rejects.toThrow();
    for (const ch of [IPC.setupStart, IPC.setupCancel, IPC.setupRestart, IPC.setupOllamaSite]) fire(ch, 'other');
    for (const fn of Object.values(actions)) expect(fn).not.toHaveBeenCalled();
  });

  it.each([
    [IPC.setupStart, 'start'],
    [IPC.setupCancel, 'cancel'],
    [IPC.setupRestart, 'restart'],
    [IPC.setupOllamaSite, 'openOllamaSite']
  ])('%s from its own window calls exactly %s', (ch, name) => {
    const { fire, calledOnly } = setup();
    fire(ch, 'mine');
    calledOnly(name);
  });

  it('view, check and choice answer their own window', async () => {
    const { call, state, actions } = setup();
    expect(await call(IPC.setupView, 'mine')).toBe(state);
    expect(await call(IPC.setupCheck, 'mine')).toBe(state);
    expect(await call(IPC.setupChoice, 'mine', { chatModel: 'small', voice: false })).toBe(state);
    expect(actions.setChoice).toHaveBeenCalledWith({ chatModel: 'small', voice: false });
  });

  it('a malformed choice is refused', async () => {
    const { call, actions } = setup();
    await expect(call(IPC.setupChoice, 'mine', { chatModel: 'huge', voice: true })).rejects.toThrow();
    await expect(call(IPC.setupChoice, 'mine', { chatModel: 'big', voice: 'yes' })).rejects.toThrow();
    await expect(call(IPC.setupChoice, 'mine', null)).rejects.toThrow();
    expect(actions.setChoice).not.toHaveBeenCalled();
  });
});
