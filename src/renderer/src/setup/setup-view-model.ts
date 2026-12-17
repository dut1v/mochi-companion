import type { ItemState, ItemStatus, PartId, SetupView } from '../../../shared/setup-types';
import { t, TEXTS, type Lang, type TextKey } from './setup-texts';

export interface Row {
  id: PartId;
  label: string;
  sizeText: string;
  status: ItemStatus;
  statusText: string;
  /** 0..1 while running with known numbers, else null. */
  progress: number | null;
  progressText: string;
  error: string | null;
  /** A failed Ollama install also offers the official download page (Windows asked for permission and was refused). */
  ollamaLink: boolean;
}

export interface HardwareLine {
  text: string;
  ok: boolean;
}

export interface SetupViewModel {
  hardware: HardwareLine[];
  rows: Row[];
  totalText: string;
  warnings: string[];
  startEnabled: boolean;
  startText: string;
  cancelVisible: boolean;
  choiceEnabled: boolean;
  restartVisible: boolean;
  blockedText: string | null;
  doneText: string | null;
}

const GB = 1e9;
const MIB = 1024 ** 2;

function decimal(n: number, digits: number, lang: Lang): string {
  const s = n.toFixed(digits);
  return lang === 'ru' ? s.replace('.', ',') : s;
}

function unit(lang: Lang, big: boolean): string {
  return lang === 'ru' ? (big ? 'ГБ' : 'МБ') : big ? 'GB' : 'MB';
}

/** Gigabytes with one decimal under 10 GB, whole above; megabytes under 1 GB. */
function amount(bytes: number, lang: Lang, inGb: boolean): string {
  if (!inGb) return String(Math.round(bytes / 1e6));
  const gb = bytes / GB;
  return decimal(gb, gb < 10 ? 1 : 0, lang);
}

export function formatBytes(bytes: number, lang: Lang): string {
  const inGb = bytes >= GB;
  return `${amount(bytes, lang, inGb)} ${unit(lang, inGb)}`;
}

/** Memory sizes from MiB: "12 GB", "5.5 GB". */
function formatMiB(mib: number, lang: Lang): string {
  const gib = mib / 1024;
  return `${Number.isInteger(gib) ? String(gib) : decimal(gib, 1, lang)} ${unit(lang, true)}`;
}

function phaseText(lang: Lang, phase: string): string {
  const key = `phase_${phase}`;
  return key in TEXTS[lang] ? TEXTS[lang][key as TextKey] : phase;
}

const VOICE_PARTS: PartId[] = ['voice', 'whisper-small', 'whisper-medium'];

function row(item: ItemState, v: SetupView, lang: Lang): Row {
  const planItem = v.plan?.items.find((p) => p.id === item.id);
  const label = t(lang, `part_${item.id}` as TextKey, { name: planItem?.model ?? '' });
  const running = item.status === 'running';
  const known = running && item.done !== null && item.total !== null && item.total > 0;
  let progressText = '';
  if (known) {
    const inGb = item.total! >= GB;
    progressText = `${amount(item.done!, lang, inGb)} / ${formatBytes(item.total!, lang)}`;
  }
  const statusText =
    item.status === 'waiting' ? TEXTS[lang].waiting : item.status === 'done' ? TEXTS[lang].doneItem : running ? phaseText(lang, item.phase) : '';
  const failed = item.status === 'failed';
  const cancelled = failed && item.error === 'cancelled';
  return {
    id: item.id,
    label,
    sizeText: item.status === 'present' ? TEXTS[lang].present : formatBytes(planItem?.sizeBytes ?? 0, lang),
    status: item.status,
    statusText,
    progress: known ? Math.min(1, item.done! / item.total!) : null,
    progressText,
    error: failed ? (cancelled ? TEXTS[lang].cancelled : item.error) : null,
    ollamaLink: item.id === 'ollama' && failed && !cancelled
  };
}

function hardwareLines(v: SetupView, lang: Lang): HardwareLine[] {
  const hw = v.hardware;
  if (!hw) return [];
  const gpu: HardwareLine =
    hw.gpu.kind === 'nvidia'
      ? { text: t(lang, 'gpuNvidia', { name: hw.gpu.name, vram: formatMiB(hw.gpu.vramMiB, lang) }), ok: hw.gpu.vramMiB >= 6144 }
      : { text: TEXTS[lang][hw.gpu.kind === 'none' ? 'gpuNone' : 'gpuUnknown'], ok: false };
  const ram: HardwareLine = { text: t(lang, 'ram', { ram: formatMiB(hw.ramMiB, lang) }), ok: hw.ramMiB >= 8192 };
  const disk: HardwareLine =
    hw.freeDiskBytes === null
      ? { text: TEXTS[lang].diskUnknown, ok: true }
      : { text: t(lang, 'disk', { free: formatBytes(hw.freeDiskBytes, lang) }), ok: !(v.plan?.blocked ?? false) };
  return [gpu, ram, disk];
}

function doneText(lang: Lang, voice: boolean, restartByHand: boolean): string {
  const done = voice ? TEXTS[lang].finished : TEXTS[lang].finishedNoVoice;
  return restartByHand ? `${done} ${TEXTS[lang].restartManual}` : done;
}

/** Everything the page shows, from the service's view. The page only copies this into the DOM. */
export function viewModel(v: SetupView, lang: Lang, canRestart = false): SetupViewModel {
  const plan = v.plan;
  const rows = v.items.map((i) => row(i, v, lang));
  const voiceInstalledNow = v.items.some((i) => VOICE_PARTS.includes(i.id) && i.status === 'done');
  const needsRestart = v.finished && voiceInstalledNow;
  const free = v.hardware?.freeDiskBytes ?? null;
  return {
    hardware: hardwareLines(v, lang),
    rows,
    totalText: plan ? (plan.totalBytes > 0 ? t(lang, 'total', { size: formatBytes(plan.totalBytes, lang) }) : TEXTS[lang].nothingToDownload) : TEXTS[lang].checking,
    warnings: plan ? plan.warnings.map((w) => TEXTS[lang][`warn_${w}` as TextKey]) : [],
    startEnabled: plan !== null && !plan.blocked && !v.running && !v.finished,
    startText: v.items.some((i) => i.status === 'failed')
      ? TEXTS[lang].retry
      : plan !== null && plan.totalBytes === 0
        ? TEXTS[lang].apply
        : TEXTS[lang].start,
    cancelVisible: v.running,
    choiceEnabled: plan !== null && !v.running,
    restartVisible: needsRestart && canRestart,
    blockedText: plan?.blocked ? t(lang, 'blocked', { size: formatBytes(Math.max(0, plan.neededBytes - (free ?? 0)), lang) }) : null,
    doneText: v.finished ? doneText(lang, v.choice.voice, needsRestart && !canRestart) : null
  };
}
