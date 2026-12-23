import type { ItemState, ItemStatus, PartId, SetupView } from '../../../shared/setup-types';
import { t, TEXTS, type Lang, type TextKey } from './setup-texts';

export interface Row {
  id: PartId;
  label: string;
  /** The exact name behind a plain one, for a tooltip. */
  hint: string;
  status: ItemStatus;
  /** At the right: how big it is, how much of it is here, or that it is done. */
  side: string;
  /** What is going on when no numbers show it. */
  note: string;
  error: string | null;
  /** A failed Ollama install also offers the official download page (Windows asked for permission and was refused). */
  ollamaLink: boolean;
}

export interface HardwareLine {
  text: string;
  ok: boolean;
}

export interface SetupViewModel {
  /** 'before' is also after a stop or a failure: the choices can be changed again. */
  mode: 'before' | 'running' | 'finished';
  title: string;
  hardware: HardwareLine[];
  rows: Row[];
  /** One bar for all parts, from the first download to the end. `busy`: something is being installed, without numbers. */
  overall: { progress: number; text: string; busy: boolean } | null;
  totalText: string;
  warnings: string[];
  startEnabled: boolean;
  startText: string;
  laterText: string;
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

/** '1.2 of 6.6 GB' */
function partOf(done: number, total: number, lang: Lang): string {
  return t(lang, 'part_of', { done: amount(done, lang, total >= GB), total: formatBytes(total, lang) });
}

function phaseText(lang: Lang, phase: string): string {
  const key = `phase_${phase}`;
  return key in TEXTS[lang] ? TEXTS[lang][key as TextKey] : phase;
}

const VOICE_PARTS: PartId[] = ['voice', 'whisper-small', 'whisper-medium'];

/** How much of a running part is here, 0..1; null: it has no numbers. */
function fraction(item: ItemState): number | null {
  return item.done !== null && item.total !== null && item.total > 0 ? Math.min(1, item.done / item.total) : null;
}

function overall(v: SetupView, lang: Lang): SetupViewModel['overall'] {
  const started = v.running || v.items.some((i) => i.status === 'done' || i.status === 'failed');
  if (!started || v.finished) return null;
  let total = 0;
  let done = 0;
  for (const i of v.items) {
    if (i.status === 'present') continue;
    const size = v.plan?.items.find((p) => p.id === i.id)?.sizeBytes ?? 0;
    total += size;
    done += size * (i.status === 'done' ? 1 : i.status === 'running' ? (fraction(i) ?? 0) : 0);
  }
  if (total === 0 || (done === 0 && !v.running)) return null;
  return { progress: done / total, text: partOf(done, total, lang), busy: v.items.some((i) => i.status === 'running' && fraction(i) === null) };
}

function row(item: ItemState, v: SetupView, lang: Lang): Row {
  const planItem = v.plan?.items.find((p) => p.id === item.id);
  const running = item.status === 'running';
  const known = running && fraction(item) !== null;
  const side = known
    ? partOf(item.done!, item.total!, lang)
    : item.status === 'present'
      ? TEXTS[lang].present
      : item.status === 'done'
        ? TEXTS[lang].doneItem
        : formatBytes(planItem?.sizeBytes ?? 0, lang);
  const failed = item.status === 'failed';
  const cancelled = failed && item.error === 'cancelled';
  return {
    id: item.id,
    label: TEXTS[lang][`part_${item.id}` as TextKey],
    hint: planItem?.model ?? '',
    status: item.status,
    side,
    note: running && !(known && item.phase === 'downloading') ? phaseText(lang, item.phase) : '',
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
    mode: v.running ? 'running' : v.finished ? 'finished' : 'before',
    title: TEXTS[lang][v.finished || (v.items.length > 0 && v.items.every((i) => i.status === 'present')) ? 'titleHere' : 'title'],
    hardware: hardwareLines(v, lang),
    rows,
    overall: overall(v, lang),
    totalText: plan ? (plan.totalBytes > 0 ? t(lang, 'total', { size: formatBytes(plan.totalBytes, lang) }) : TEXTS[lang].nothingToDownload) : TEXTS[lang].checking,
    warnings: plan ? plan.warnings.map((w) => TEXTS[lang][`warn_${w}` as TextKey]) : [],
    startEnabled: plan !== null && !plan.blocked && !v.running && !v.finished,
    startText: v.items.some((i) => i.status === 'failed')
      ? TEXTS[lang].retry
      : plan !== null && plan.totalBytes === 0
        ? TEXTS[lang].apply
        : TEXTS[lang].start,
    laterText: v.finished ? TEXTS[lang].close : TEXTS[lang].later,
    cancelVisible: v.running,
    choiceEnabled: plan !== null && !v.running,
    restartVisible: needsRestart && canRestart,
    blockedText: plan?.blocked ? t(lang, 'blocked', { size: formatBytes(Math.max(0, plan.neededBytes - (free ?? 0)), lang) }) : null,
    doneText: v.finished ? doneText(lang, v.choice.voice, needsRestart && !canRestart) : null
  };
}
