import { describe, expect, it } from 'vitest';
import type { SettingChange } from '../settings-file';
import { BIG_CHAT_MODEL, SMALL_CHAT_MODEL } from './chat-models';
import type { Hardware } from './hardware';
import type { Parts, Progress } from './parts';
import type { Installed } from './setup-plan';
import { needsSetup, SetupService, type SetupView } from './setup-service';

const STRONG: Hardware = { gpu: { kind: 'nvidia', name: 'RTX', vramMiB: 12288 }, ramMiB: 16384, freeDiskBytes: 500 * 1024 ** 3 };
const NOTHING: Installed = { ollamaExe: null, models: [], voiceEnv: false, whisper: [] };

function fakeParts(fail: Partial<Record<keyof Parts, string>> = {}) {
  const calls: string[] = [];
  const signals: AbortSignal[] = [];
  let gate: (() => void) | null = null;
  const step = async (name: keyof Parts, label: string, p: (s: Progress) => void, signal: AbortSignal) => {
    calls.push(label);
    signals.push(signal);
    p({ done: 1, total: 2, phase: 'downloading' });
    if (fail[name]) {
      const msg = fail[name]!;
      delete fail[name]; // fails once, works on the retry
      throw new Error(msg);
    }
  };
  const parts: Parts = {
    installOllama: (p, s) => step('installOllama', 'installOllama', p, s),
    pullModel: (n, p, s) => step('pullModel', `pullModel ${n}`, p, s),
    installVoice: (nv, p, s) => step('installVoice', `installVoice ${nv}`, p, s),
    downloadWhisper: (size, p, s) => step('downloadWhisper', `downloadWhisper ${size}`, p, s)
  };
  return {
    parts,
    calls,
    signals,
    /** Makes installOllama hang until released or aborted. */
    hangOllama() {
      parts.installOllama = (_p, signal) => {
        calls.push('installOllama');
        signals.push(signal);
        return new Promise<void>((resolve, reject) => {
          gate = resolve;
          signal.addEventListener('abort', () => reject(new Error('cancelled')));
        });
      };
    },
    release: () => gate?.()
  };
}

function service(o: { hw?: Hardware; installed?: Installed; parts: Parts }) {
  const saves: SettingChange[][] = [];
  const views: SetupView[] = [];
  const logs: string[] = [];
  const s = new SetupService({
    probe: async () => o.hw ?? STRONG,
    installed: async () => o.installed ?? NOTHING,
    parts: o.parts,
    save: (c) => saves.push(c),
    onChange: (v) => views.push(v),
    log: (l) => logs.push(l)
  });
  return { s, saves, views, logs };
}

describe('SetupService.start', () => {
  it('runs the missing parts in order on a strong PC', async () => {
    const f = fakeParts();
    const { s, saves, logs } = service({ parts: f.parts });
    await s.check();
    await s.start();
    expect(f.calls).toEqual(['installOllama', `pullModel ${BIG_CHAT_MODEL.name}`, 'installVoice true', 'downloadWhisper small', 'downloadWhisper medium']);
    expect(saves).toEqual([
      [{ path: ['ollama', 'model'], value: BIG_CHAT_MODEL.name }],
      [
        { path: ['voice', 'enabled'], value: true },
        { path: ['voice', 'whisperModel'], value: 'medium' }
      ]
    ]);
    expect(s.view().finished).toBe(true);
    expect(s.view().items.every((i) => i.status === 'done')).toBe(true);
    expect(logs).toContain('[setup] model: done');
  });

  it('present parts are skipped', async () => {
    const f = fakeParts();
    const installed: Installed = { ollamaExe: 'C:\\o.exe', models: [BIG_CHAT_MODEL.name], voiceEnv: false, whisper: [] };
    const { s, saves } = service({ installed, parts: f.parts });
    await s.check();
    await s.start();
    expect(f.calls).toEqual(['installVoice true', 'downloadWhisper small', 'downloadWhisper medium']);
    expect(saves[0]).toEqual([{ path: ['ollama', 'model'], value: BIG_CHAT_MODEL.name }]);
  });

  it('a failing part stops the rest; Start again goes on from there', async () => {
    const f = fakeParts({ installVoice: 'Package install failed (code 1)' });
    const { s, saves, logs } = service({ parts: f.parts });
    await s.check();
    await s.start();
    const v = s.view();
    expect(v.items.find((i) => i.id === 'voice')).toMatchObject({ status: 'failed', error: 'Package install failed (code 1)' });
    expect(v.items.find((i) => i.id === 'whisper-small')?.status).toBe('waiting');
    expect(v.running).toBe(false);
    expect(v.finished).toBe(false);
    expect(saves).toEqual([[{ path: ['ollama', 'model'], value: BIG_CHAT_MODEL.name }]]);
    expect(logs).toContain('[setup] voice: failed (downloading)');
    await s.start();
    expect(f.calls).toEqual([
      'installOllama', `pullModel ${BIG_CHAT_MODEL.name}`, 'installVoice true',
      'installVoice true', 'downloadWhisper small', 'downloadWhisper medium'
    ]);
    expect(s.view().finished).toBe(true);
  });

  it('voice off: nothing voice is installed and voice.enabled = false is saved at the end', async () => {
    const f = fakeParts();
    const { s, saves } = service({ parts: f.parts });
    await s.check();
    s.setChoice({ chatModel: 'small', voice: false });
    await s.start();
    expect(f.calls).toEqual(['installOllama', `pullModel ${SMALL_CHAT_MODEL.name}`]);
    expect(saves.at(-1)).toEqual([{ path: ['voice', 'enabled'], value: false }]);
  });

  it('a second start while running does nothing', async () => {
    const f = fakeParts();
    f.hangOllama();
    const { s } = service({ parts: f.parts });
    await s.check();
    const first = s.start();
    await s.start();
    expect(f.calls).toEqual(['installOllama']);
    expect(s.view().running).toBe(true);
    f.release();
    await first;
  });

  it('setChoice is ignored while running', async () => {
    const f = fakeParts();
    f.hangOllama();
    const { s } = service({ parts: f.parts });
    await s.check();
    const first = s.start();
    s.setChoice({ chatModel: 'small', voice: false });
    expect(s.view().choice).toEqual({ chatModel: 'big', voice: true });
    f.release();
    await first;
  });

  it('blocked by disk space: start does nothing', async () => {
    const f = fakeParts();
    const { s } = service({ hw: { ...STRONG, freeDiskBytes: 1000 }, parts: f.parts });
    await s.check();
    expect(s.view().plan?.blocked).toBe(true);
    await s.start();
    expect(f.calls).toEqual([]);
  });

  it('cancel aborts the running part, which fails as cancelled', async () => {
    const f = fakeParts();
    f.hangOllama();
    const { s } = service({ parts: f.parts });
    await s.check();
    const run = s.start();
    s.cancel();
    await run;
    expect(f.signals[0]!.aborted).toBe(true);
    expect(s.view().items[0]).toMatchObject({ id: 'ollama', status: 'failed', error: 'cancelled' });
    expect(s.view().running).toBe(false);
  });

  it('progress reaches the view while a part runs', async () => {
    const f = fakeParts();
    const { s, views } = service({ parts: f.parts });
    await s.check();
    await s.start();
    expect(views.some((v) => v.items.some((i) => i.status === 'running' && i.done === 1 && i.total === 2))).toBe(true);
  });
});

describe('SetupService while running', () => {
  it('a check that returns during a run does not replace the parts being installed', async () => {
    const f = fakeParts();
    f.hangOllama();
    let releaseProbe!: () => void;
    let gated = false;
    const s = new SetupService({
      probe: () => (gated ? new Promise<Hardware>((r) => (releaseProbe = () => r(STRONG))) : Promise.resolve(STRONG)),
      installed: async () => NOTHING,
      parts: f.parts,
      save: () => {},
      onChange: () => {},
      log: () => {}
    });
    await s.check();
    gated = true;
    const checking = s.check(); // the window reopened: a re-check is in flight
    const running = s.start(); // Start clicked before it returns
    releaseProbe();
    await checking;
    expect(s.view().items.find((i) => i.id === 'ollama')!.status).toBe('running');
    f.release();
    await running;
    expect(s.view().items.every((i) => i.status === 'done')).toBe(true);
  });

  it('progress reaches the window at most every 100 ms; status changes always do', async () => {
    let t = 0;
    const views: SetupView[] = [];
    const parts: Parts = {
      installOllama: async (p) => {
        for (let i = 0; i < 50; i++) p({ done: i, total: 50, phase: 'downloading' }); // same instant
        t += 150;
        p({ done: 50, total: 50, phase: 'downloading' });
      },
      pullModel: async () => {},
      installVoice: async () => {},
      downloadWhisper: async () => {}
    };
    const s = new SetupService({
      probe: async () => STRONG,
      installed: async () => NOTHING,
      parts,
      save: () => {},
      onChange: (v) => views.push(v),
      log: () => {},
      now: () => t
    });
    await s.check();
    await s.start();
    const ollamaDownloading = views.filter((v) => v.items[0]!.status === 'running' && v.items[0]!.phase === 'downloading');
    expect(ollamaDownloading.map((v) => v.items[0]!.done)).toEqual([0, 50]);
    expect(views.at(-1)!.items.every((i) => i.status === 'done')).toBe(true);
  });
});

describe('SetupService.check', () => {
  it('the first check picks the recommended choice, later ones keep the user’s', async () => {
    const f = fakeParts();
    const weak: Hardware = { gpu: { kind: 'none' }, ramMiB: 16384, freeDiskBytes: null };
    const { s } = service({ hw: weak, parts: f.parts });
    expect((await s.check()).choice).toEqual({ chatModel: 'small', voice: true });
    s.setChoice({ chatModel: 'big', voice: true });
    expect((await s.check()).choice).toEqual({ chatModel: 'big', voice: true });
  });

  it('nothing to download: not finished until applied, and Apply saves the choice', async () => {
    const f = fakeParts();
    const installed: Installed = { ollamaExe: 'C:\\o.exe', models: [BIG_CHAT_MODEL.name], voiceEnv: true, whisper: ['small', 'medium'] };
    const { s, saves } = service({ installed, parts: f.parts });
    const v = await s.check();
    expect(v.items.every((i) => i.status === 'present')).toBe(true);
    expect(v.plan?.totalBytes).toBe(0);
    expect(v.finished).toBe(false);
    await s.start();
    expect(f.calls).toEqual([]);
    expect(saves.flat()).toContainEqual({ path: ['voice', 'enabled'], value: true });
    expect(s.view().finished).toBe(true);
  });

  it('voice turned off while the rest is there: Apply saves voice.enabled = false', async () => {
    const f = fakeParts();
    const installed: Installed = { ollamaExe: 'C:\\o.exe', models: [BIG_CHAT_MODEL.name], voiceEnv: false, whisper: [] };
    const { s, saves } = service({ installed, parts: f.parts });
    await s.check();
    const v = s.setChoice({ chatModel: 'big', voice: false });
    expect(v.plan?.totalBytes).toBe(0);
    expect(v.finished).toBe(false);
    await s.start();
    expect(f.calls).toEqual([]);
    expect(saves.flat()).toContainEqual({ path: ['voice', 'enabled'], value: false });
    expect(s.view().finished).toBe(true);
  });

  it('a new choice after a finished run needs another Apply', async () => {
    const f = fakeParts();
    const installed: Installed = { ollamaExe: 'C:\\o.exe', models: [BIG_CHAT_MODEL.name, SMALL_CHAT_MODEL.name], voiceEnv: true, whisper: ['small'] };
    const { s } = service({ installed, parts: f.parts });
    await s.check();
    await s.start();
    expect(s.view().finished).toBe(true);
    expect((await s.check()).finished).toBe(true);
    expect(s.setChoice({ chatModel: 'small', voice: true }).finished).toBe(false);
  });
});

describe('needsSetup', () => {
  const all: Installed = { ollamaExe: 'C:\\o.exe', models: ['m:1'], voiceEnv: true, whisper: ['small'] };
  it('nothing missing → false', () => expect(needsSetup(all, { model: 'm:1', voiceEnabled: true }, true)).toBe(false));
  it('no Ollama → true', () => expect(needsSetup({ ...all, ollamaExe: null }, { model: 'm:1', voiceEnabled: true }, true)).toBe(true));
  it('model not pulled → true', () => expect(needsSetup(all, { model: 'other:1', voiceEnabled: true }, true)).toBe(true));
  it('voice on but no helper → true', () => expect(needsSetup(all, { model: 'm:1', voiceEnabled: true }, false)).toBe(true));
  it('voice off and no helper → false', () => expect(needsSetup(all, { model: 'm:1', voiceEnabled: false }, false)).toBe(false));
});
