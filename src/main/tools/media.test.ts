import { describe, expect, it, vi } from 'vitest';
import { VK, mediaControlTool, setVolumeTool, volumePlan, type KeyPresser } from './media';

const ctx = { signal: new AbortController().signal, now: () => 0 };

function fakeKeys() {
  const press = vi.fn<(vk: number, times?: number) => void>();
  return { keys: { press } as KeyPresser, press };
}

describe('volumePlan', () => {
  it('plans levels and changes', () => {
    expect(volumePlan({ level: 30 })).toEqual([{ vk: VK.volumeDown, times: 50 }, { vk: VK.volumeUp, times: 15 }]);
    expect(volumePlan({ level: 0 })).toEqual([{ vk: VK.volumeDown, times: 50 }]);
    expect(volumePlan({ level: 100 })).toEqual([{ vk: VK.volumeDown, times: 50 }, { vk: VK.volumeUp, times: 50 }]);
    expect(volumePlan({ change: 'up' })).toEqual([{ vk: VK.volumeUp, times: 5 }]);
    expect(volumePlan({ change: 'down' })).toEqual([{ vk: VK.volumeDown, times: 5 }]);
    expect(volumePlan({ change: 'mute' })).toEqual([{ vk: VK.volumeMute, times: 1 }]);
  });
});

describe('media_control', () => {
  it('presses the matching key', async () => {
    for (const [action, vk] of [['play_pause', VK.playPause], ['next', VK.next], ['previous', VK.previous]] as const) {
      const { keys, press } = fakeKeys();
      const r = await mediaControlTool(keys).run({ action }, ctx);
      expect(r.ok).toBe(true);
      expect(r.followUp).toBe(false);
      expect(press).toHaveBeenCalledWith(vk, 1);
    }
  });
  it('is an honest failure without keys', async () => {
    const r = await mediaControlTool(null).run({ action: 'next' }, ctx);
    expect(r).toEqual({ ok: false, text: "I can't reach the media keys right now.", followUp: true });
  });
  it('reports a throwing key press as a failure', async () => {
    const press = vi.fn(() => {
      throw new Error('boom');
    });
    const r = await mediaControlTool({ press }).run({ action: 'next' }, ctx);
    expect(r.ok).toBe(false);
    expect(r.followUp).toBe(true);
  });
});

describe('set_volume', () => {
  it('needs exactly one of level or change', async () => {
    const { keys, press } = fakeKeys();
    const tool = setVolumeTool(keys);
    for (const args of [{} as Record<string, string | number>, { level: 10, change: 'up' }]) {
      const r = await tool.run(args, ctx);
      expect(r).toEqual({ ok: false, text: 'Give either level or change.', followUp: true });
    }
    expect(press).not.toHaveBeenCalled();
  });
  it('presses the planned keys', async () => {
    const { keys, press } = fakeKeys();
    const r = await setVolumeTool(keys).run({ level: 30 }, ctx);
    expect(r.ok).toBe(true);
    expect(r.followUp).toBe(false);
    expect(press.mock.calls).toEqual([[VK.volumeDown, 50], [VK.volumeUp, 15]]);
  });
  it('mutes', async () => {
    const { keys, press } = fakeKeys();
    await setVolumeTool(keys).run({ change: 'mute' }, ctx);
    expect(press.mock.calls).toEqual([[VK.volumeMute, 1]]);
  });
  it('is an honest failure without keys', async () => {
    const r = await setVolumeTool(null).run({ level: 10 }, ctx);
    expect(r).toEqual({ ok: false, text: "I can't reach the media keys right now.", followUp: true });
  });
});
