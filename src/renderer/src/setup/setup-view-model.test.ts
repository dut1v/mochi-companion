import { describe, expect, it } from 'vitest';
import type { ItemState, SetupPlan, SetupView } from '../../../shared/setup-types';
import { formatBytes, viewModel } from './setup-view-model';
import { TEXTS } from './setup-texts';

const plan = (over: Partial<SetupPlan> = {}): SetupPlan => ({
  items: [
    { id: 'ollama', sizeBytes: 1_200_000_000, present: true },
    { id: 'model', sizeBytes: 6_600_000_000, present: false, model: 'ornith-1.5:9b' },
    { id: 'voice', sizeBytes: 2_700_000_000, present: false }
  ],
  totalBytes: 9_300_000_000,
  neededBytes: 9_300_000_000 + 2 * 1024 ** 3,
  blocked: false,
  warnings: [],
  whisperModel: 'small',
  nvidiaPackages: true,
  ...over
});
const item = (id: ItemState['id'], status: ItemState['status'], over: Partial<ItemState> = {}): ItemState => ({
  id, status, done: null, total: null, phase: '', error: null, ...over
});
const view = (over: Partial<SetupView> = {}): SetupView => ({
  hardware: { gpu: { kind: 'nvidia', name: 'RTX 3060', vramMiB: 12288 }, ramMiB: 16384, freeDiskBytes: 100e9 },
  plan: plan(),
  choice: { chatModel: 'big', voice: true },
  running: false,
  finished: false,
  items: [item('ollama', 'present'), item('model', 'waiting'), item('voice', 'waiting')],
  ...over
});

describe('formatBytes', () => {
  it('gigabytes with one decimal, comma in Russian', () => {
    expect(formatBytes(6_600_000_000, 'ru')).toBe('6,6 ГБ');
    expect(formatBytes(6_600_000_000, 'en')).toBe('6.6 GB');
    expect(formatBytes(500_000_000, 'en')).toBe('500 MB');
    expect(formatBytes(500_000_000, 'ru')).toBe('500 МБ');
  });
});

describe('viewModel', () => {
  it('present parts say so instead of a size', () => {
    const vm = viewModel(view(), 'ru');
    expect(vm.rows[0]!.sizeText).toBe(TEXTS.ru.present);
    expect(viewModel(view(), 'en').rows[0]!.sizeText).toBe('already installed');
    expect(vm.rows[1]!.sizeText).toBe('6,6 ГБ');
    expect(vm.totalText).toContain('9,3 ГБ');
  });
  it('blocked: Start off and the text says how much to free', () => {
    const v = view({ plan: plan({ blocked: true }), hardware: { gpu: { kind: 'none' }, ramMiB: 16384, freeDiskBytes: 5e9 } });
    const vm = viewModel(v, 'en');
    expect(vm.startEnabled).toBe(false);
    // needs 9.3 GB + 2 GiB = ~11.45 GB, has 5 GB → free ~6.4 GB more
    expect(vm.blockedText).toContain('6.4 GB');
  });
  it('running: Start off, Stop shown, the running part has progress', () => {
    const v = view({ running: true, items: [item('ollama', 'present'), item('model', 'running', { done: 1_230_000_000, total: 6_600_000_000, phase: 'downloading' }), item('voice', 'waiting')] });
    const vm = viewModel(v, 'ru');
    expect(vm.startEnabled).toBe(false);
    expect(vm.cancelVisible).toBe(true);
    expect(vm.choiceEnabled).toBe(false);
    expect(vm.rows[1]!.progress).toBeCloseTo(1.23 / 6.6);
    expect(vm.rows[1]!.progressText).toBe('1,2 / 6,6 ГБ');
  });
  it('every warning has its own line', () => {
    const v = view({ plan: plan({ warnings: ['no-nvidia', 'small-gpu', 'gpu-unknown', 'low-ram'] }) });
    const lines = viewModel(v, 'ru').warnings;
    expect(lines).toHaveLength(4);
    expect(new Set(lines).size).toBe(4);
  });
  it('a failed part shows its error; a failed Ollama also offers the manual download', () => {
    const v = view({ items: [item('ollama', 'failed', { error: 'Ollama setup failed (code 1)' }), item('model', 'waiting'), item('voice', 'waiting')] });
    const vm = viewModel(v, 'en');
    expect(vm.rows[0]!.error).toBe('Ollama setup failed (code 1)');
    expect(vm.rows[0]!.ollamaLink).toBe(true);
    expect(vm.rows[1]!.ollamaLink).toBe(false);
    expect(vm.startText).toBe(TEXTS.en.retry);
  });
  it('a cancelled part says stopped, not an error code', () => {
    const v = view({ items: [item('ollama', 'present'), item('model', 'failed', { error: 'cancelled' }), item('voice', 'waiting')] });
    expect(viewModel(v, 'ru').rows[1]!.error).toBe(TEXTS.ru.cancelled);
  });
  it('finished after installing voice: restart button when it can restart, a hint in the dev copy', () => {
    const items = [item('ollama', 'present'), item('model', 'done'), item('voice', 'done')];
    const done = viewModel(view({ finished: true, items }), 'en', true);
    expect(done.restartVisible).toBe(true);
    expect(done.doneText).toBe(TEXTS.en.finished);
    const dev = viewModel(view({ finished: true, items }), 'en', false);
    expect(dev.restartVisible).toBe(false);
    expect(dev.doneText).toContain(TEXTS.en.restartManual);
    expect(dev.startEnabled).toBe(false);
  });
  it('finished with nothing new for the voice: no restart needed', () => {
    const items = [item('ollama', 'present'), item('model', 'done'), item('voice', 'present')];
    expect(viewModel(view({ finished: true, items }), 'en', true).restartVisible).toBe(false);
  });
  it('the PC block marks a strong card ok and a missing one with a warning', () => {
    expect(viewModel(view(), 'en').hardware[0]).toEqual({ text: 'Graphics card: RTX 3060, 12 GB', ok: true });
    const none = viewModel(view({ hardware: { gpu: { kind: 'none' }, ramMiB: 4096, freeDiskBytes: null } }), 'en').hardware;
    expect(none.map((l) => l.ok)).toEqual([false, false, true]);
  });
  it('nothing to download: the button applies the choice', () => {
    const items = [item('ollama', 'present'), item('model', 'present'), item('voice', 'present')];
    const vm = viewModel(view({ items, plan: plan({ totalBytes: 0, neededBytes: 2 * 1024 ** 3 }) }), 'ru');
    expect(vm.startEnabled).toBe(true);
    expect(vm.startText).toBe(TEXTS.ru.apply);
    expect(vm.doneText).toBeNull();
  });
  it('finished with voice off: the done text does not tell to hold the key', () => {
    const items = [item('ollama', 'present'), item('model', 'done')];
    const vm = viewModel(view({ finished: true, items, choice: { chatModel: 'big', voice: false } }), 'en', true);
    expect(vm.doneText).toBe(TEXTS.en.finishedNoVoice);
    expect(vm.doneText).not.toContain('`');
  });
  it('before the first check: nothing to start', () => {
    const vm = viewModel(view({ plan: null, hardware: null, items: [] }), 'en');
    expect(vm.startEnabled).toBe(false);
    expect(vm.rows).toEqual([]);
  });
});
