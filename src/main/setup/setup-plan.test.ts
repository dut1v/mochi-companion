import { describe, expect, it } from 'vitest';
import type { Gpu, Hardware } from './hardware';
import { BIG_CHAT_MODEL, SMALL_CHAT_MODEL } from './chat-models';
import { DISK_MARGIN_BYTES, hasModel, planSetup, recommendChoice, SIZES, type Installed } from './setup-plan';

const GiB = 1024 ** 3;
const hw = (gpu: Gpu, ramMiB = 16384, free: number | null = 500 * GiB): Hardware => ({ gpu, ramMiB, freeDiskBytes: free });
const nvidia = (vramMiB: number): Gpu => ({ kind: 'nvidia', name: 'RTX', vramMiB });
const NOTHING: Installed = { ollamaExe: null, models: [], voiceEnv: false, whisper: [] };

describe('recommendChoice + planSetup', () => {
  it('strong NVIDIA: big model, medium whisper, CUDA packages, no warnings', () => {
    const h = hw(nvidia(12288));
    const choice = recommendChoice(h);
    expect(choice).toEqual({ chatModel: 'big', voice: true });
    const plan = planSetup(h, NOTHING, choice);
    expect(plan.warnings).toEqual([]);
    expect(plan.whisperModel).toBe('medium');
    expect(plan.nvidiaPackages).toBe(true);
    expect(plan.items.map((i) => i.id)).toEqual(['ollama', 'model', 'voice', 'whisper-small', 'whisper-medium']);
    expect(plan.items.find((i) => i.id === 'model')).toMatchObject({ model: BIG_CHAT_MODEL.name, sizeBytes: BIG_CHAT_MODEL.sizeBytes });
    expect(plan.items.find((i) => i.id === 'voice')?.sizeBytes).toBe(SIZES.voiceBase + SIZES.voiceCuda);
    expect(plan.totalBytes).toBe(SIZES.ollama + BIG_CHAT_MODEL.sizeBytes + SIZES.voiceBase + SIZES.voiceCuda + SIZES.whisperSmall + SIZES.whisperMedium);
    expect(plan.neededBytes).toBe(plan.totalBytes + DISK_MARGIN_BYTES);
    expect(plan.blocked).toBe(false);
  });

  it('NVIDIA 4 GB: small model preselected, small-gpu warning, small whisper, CUDA packages', () => {
    const h = hw(nvidia(4096));
    expect(recommendChoice(h).chatModel).toBe('small');
    const plan = planSetup(h, NOTHING, recommendChoice(h));
    expect(plan.warnings).toEqual(['small-gpu']);
    expect(plan.whisperModel).toBe('small');
    expect(plan.nvidiaPackages).toBe(true);
    expect(plan.items.map((i) => i.id)).not.toContain('whisper-medium');
    expect(plan.items.find((i) => i.id === 'model')?.model).toBe(SMALL_CHAT_MODEL.name);
  });

  it('exactly 6 GB of VRAM counts as enough', () => {
    const h = hw(nvidia(6144));
    expect(recommendChoice(h).chatModel).toBe('big');
    expect(planSetup(h, NOTHING, recommendChoice(h)).whisperModel).toBe('medium');
  });

  it('no NVIDIA: small model, no-nvidia, no CUDA packages', () => {
    const h = hw({ kind: 'none' });
    expect(recommendChoice(h).chatModel).toBe('small');
    const plan = planSetup(h, NOTHING, recommendChoice(h));
    expect(plan.warnings).toEqual(['no-nvidia']);
    expect(plan.nvidiaPackages).toBe(false);
    expect(plan.items.find((i) => i.id === 'voice')?.sizeBytes).toBe(SIZES.voiceBase);
  });

  it('unknown GPU: big model stays, gpu-unknown warning, CPU packages', () => {
    const h = hw({ kind: 'unknown' });
    expect(recommendChoice(h).chatModel).toBe('big');
    const plan = planSetup(h, NOTHING, recommendChoice(h));
    expect(plan.warnings).toEqual(['gpu-unknown']);
    expect(plan.nvidiaPackages).toBe(false);
    expect(plan.whisperModel).toBe('small');
  });

  it('6 GB RAM on a strong card: small model, low-ram', () => {
    const h = hw(nvidia(12288), 6144);
    expect(recommendChoice(h).chatModel).toBe('small');
    expect(planSetup(h, NOTHING, recommendChoice(h)).warnings).toEqual(['low-ram']);
  });

  it('warnings follow the PC, not the choice', () => {
    const h = hw({ kind: 'none' });
    expect(planSetup(h, NOTHING, { chatModel: 'big', voice: true }).warnings).toEqual(['no-nvidia']);
  });

  it('present parts are free and listed as present', () => {
    const installed: Installed = { ollamaExe: 'C:\\o.exe', models: ['ornith-1.5:9b'], voiceEnv: false, whisper: [] };
    const plan = planSetup(hw(nvidia(12288)), installed, { chatModel: 'big', voice: true });
    expect(plan.items.find((i) => i.id === 'ollama')?.present).toBe(true);
    expect(plan.items.find((i) => i.id === 'model')?.present).toBe(true);
    expect(plan.totalBytes).toBe(SIZES.voiceBase + SIZES.voiceCuda + SIZES.whisperSmall + SIZES.whisperMedium);
  });

  it('everything present: nothing to download', () => {
    const installed: Installed = { ollamaExe: 'C:\\o.exe', models: ['ornith-1.5:9b'], voiceEnv: true, whisper: ['small', 'medium'] };
    const plan = planSetup(hw(nvidia(12288)), installed, { chatModel: 'big', voice: true });
    expect(plan.items.every((i) => i.present)).toBe(true);
    expect(plan.totalBytes).toBe(0);
  });

  it('voice off: no voice or whisper items', () => {
    const plan = planSetup(hw(nvidia(12288)), NOTHING, { chatModel: 'big', voice: false });
    expect(plan.items.map((i) => i.id)).toEqual(['ollama', 'model']);
  });

  it('blocked when free disk < total + 2 GiB, not blocked when unknown (null)', () => {
    const choice = { chatModel: 'big' as const, voice: true };
    const total = planSetup(hw(nvidia(12288)), NOTHING, choice).totalBytes;
    expect(planSetup(hw(nvidia(12288), 16384, total + DISK_MARGIN_BYTES - 1), NOTHING, choice).blocked).toBe(true);
    expect(planSetup(hw(nvidia(12288), 16384, total + DISK_MARGIN_BYTES), NOTHING, choice).blocked).toBe(false);
    expect(planSetup(hw(nvidia(12288), 16384, null), NOTHING, choice).blocked).toBe(false);
    expect(DISK_MARGIN_BYTES).toBe(2 * GiB);
  });
});

describe('hasModel', () => {
  it('matches the exact tag, and a bare name matches :latest', () => {
    expect(hasModel(['qwen:latest'], 'qwen')).toBe(true);
    expect(hasModel(['ornith-1.5:9b'], 'ornith-1.5:9b')).toBe(true);
    expect(hasModel(['ornith-1.5:9b'], 'ornith-1.5')).toBe(false);
    expect(hasModel([], 'x')).toBe(false);
  });
});
