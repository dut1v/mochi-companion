import { BIG_CHAT_MODEL, SMALL_CHAT_MODEL } from './chat-models';
import type { Choice, Hardware, PartId, PlanItem, SetupPlan, Warning } from '../../shared/setup-types';

export type { Choice, PartId, PlanItem, SetupPlan, Warning };

/** What is already on the PC. */
export interface Installed {
  ollamaExe: string | null;
  models: string[];
  voiceEnv: boolean;
  whisper: ('small' | 'medium')[];
}

/** Rough download sizes for the setup window (the model sizes come from chat-models). */
export const SIZES = {
  ollama: 1_200_000_000,
  voiceBase: 700_000_000,
  voiceCuda: 2_000_000_000,
  whisperSmall: 500_000_000,
  whisperMedium: 1_550_000_000
};
export const MIN_VRAM_MIB_BIG = 6144;
export const LOW_RAM_MIB = 8192;
export const DISK_MARGIN_BYTES = 2 * 1024 ** 3;

const strongNvidia = (hw: Hardware): boolean => hw.gpu.kind === 'nvidia' && hw.gpu.vramMiB >= MIN_VRAM_MIB_BIG;

/** The smaller model on a weak or GPU-less PC; an unknown GPU keeps the usual one (with a warning). */
export function recommendChoice(hw: Hardware): Choice {
  const weakGpu = (hw.gpu.kind === 'nvidia' && hw.gpu.vramMiB < MIN_VRAM_MIB_BIG) || hw.gpu.kind === 'none';
  return { chatModel: weakGpu || hw.ramMiB < LOW_RAM_MIB ? 'small' : 'big', voice: true };
}

/** Exact tag match; a bare name also matches its ":latest". */
export function hasModel(models: string[], name: string): boolean {
  return models.some((m) => m === name || (!name.includes(':') && m === `${name}:latest`));
}

export function planSetup(hw: Hardware, installed: Installed, choice: Choice): SetupPlan {
  const warnings: Warning[] = [];
  if (hw.gpu.kind === 'none') warnings.push('no-nvidia');
  if (hw.gpu.kind === 'nvidia' && hw.gpu.vramMiB < MIN_VRAM_MIB_BIG) warnings.push('small-gpu');
  if (hw.gpu.kind === 'unknown') warnings.push('gpu-unknown');
  if (hw.ramMiB < LOW_RAM_MIB) warnings.push('low-ram');

  const whisperModel = strongNvidia(hw) ? 'medium' : 'small';
  const nvidiaPackages = hw.gpu.kind === 'nvidia';
  const chat = choice.chatModel === 'big' ? BIG_CHAT_MODEL : SMALL_CHAT_MODEL;

  const items: PlanItem[] = [
    { id: 'ollama', sizeBytes: SIZES.ollama, present: installed.ollamaExe !== null },
    { id: 'model', sizeBytes: chat.sizeBytes, present: hasModel(installed.models, chat.name), model: chat.name }
  ];
  if (choice.voice) {
    items.push({ id: 'voice', sizeBytes: SIZES.voiceBase + (nvidiaPackages ? SIZES.voiceCuda : 0), present: installed.voiceEnv });
    items.push({ id: 'whisper-small', sizeBytes: SIZES.whisperSmall, present: installed.whisper.includes('small') });
    if (whisperModel === 'medium') {
      items.push({ id: 'whisper-medium', sizeBytes: SIZES.whisperMedium, present: installed.whisper.includes('medium') });
    }
  }
  const totalBytes = items.reduce((sum, i) => sum + (i.present ? 0 : i.sizeBytes), 0);
  const neededBytes = totalBytes + DISK_MARGIN_BYTES;
  return {
    items,
    totalBytes,
    neededBytes,
    blocked: hw.freeDiskBytes !== null && hw.freeDiskBytes < neededBytes,
    warnings,
    whisperModel,
    nvidiaPackages
  };
}
