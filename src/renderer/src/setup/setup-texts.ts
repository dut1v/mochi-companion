// Texts of the first-setup window, in Russian and English (by the system language).
// {name} placeholders are filled by the view model.

export type Lang = 'ru' | 'en';

export function pickLang(locale: string): Lang {
  return /^ru\b/i.test(locale) ? 'ru' : 'en';
}

const ru = {
  title: 'Mochi переезжает к вам',
  titleHere: 'Mochi переехала к вам',
  checking: 'Проверяю компьютер…',
  yourPc: 'Ваш компьютер',
  gpuNvidia: 'Видеокарта: {name}, {vram}',
  gpuNone: 'Видеокарта NVIDIA не найдена',
  gpuUnknown: 'Видеокарту определить не удалось',
  ram: 'Оперативная память: {ram}',
  disk: 'Свободно на диске: {free}',
  diskUnknown: 'Сколько свободно на диске, узнать не удалось',
  toDownload: 'Что ей нужно',
  voiceToggle: 'Говорить с ней, удерживая клавишу `',
  modelLabel: 'Её ум',
  modelBig: 'Обычный',
  modelSmall: 'Поменьше',
  modelHint: 'Поменьше: для слабых компьютеров, просьбы понимает хуже.',
  part_ollama: 'Ollama, запускает её на этом компьютере',
  part_model: 'Её ум',
  part_voice: 'Голосовой модуль',
  'part_whisper-small': 'Слух (быстрый)',
  'part_whisper-medium': 'Слух',
  present: 'уже есть',
  doneItem: 'готово',
  total: 'Всего скачать: {size}',
  part_of: '{done} из {total}',
  nothingToDownload: 'Скачивать ничего не нужно.',
  'warn_no-nvidia': 'Видеокарты NVIDIA нет: отвечать она будет медленнее, поэтому выбран ум поменьше.',
  'warn_small-gpu': 'У видеокарты меньше 6 ГБ памяти, поэтому выбран ум поменьше.',
  'warn_gpu-unknown': 'Видеокарту определить не удалось. Если отвечать она будет медленно, выберите ум поменьше.',
  'warn_low-ram': 'Оперативной памяти меньше 8 ГБ: выбран ум поменьше, и всё равно может быть медленно.',
  blocked: 'Не хватает места на диске: освободите ещё {size}.',
  later: 'Позже',
  close: 'Закрыть',
  closeNote: 'Можно закрыть и закончить позже.',
  start: 'Начать',
  apply: 'Применить',
  retry: 'Повторить',
  stop: 'Остановить',
  ollamaSite: 'Скачать Ollama вручную',
  cancelled: 'остановлено',
  phase_downloading: 'скачивается',
  phase_installing: 'устанавливается (Windows может спросить разрешение)',
  phase_starting: 'запускается',
  phase_uv: 'скачивается установщик Python',
  phase_python: 'ставится Python',
  phase_packages: 'ставятся пакеты (это долго)',
  finished: 'Готово! Удерживайте ` и говорите или дважды щёлкните по Mochi, чтобы написать.',
  finishedNoVoice: 'Готово! Дважды щёлкните по Mochi, чтобы написать.',
  restart: 'Перезапустить Mochi',
  restartManual: 'Перезапустите Mochi (npm run dev), чтобы включился голос.'
};

const en: Record<keyof typeof ru, string> = {
  title: 'Mochi is moving in',
  titleHere: 'Mochi has moved in',
  checking: 'Checking your PC…',
  yourPc: 'Your PC',
  gpuNvidia: 'Graphics card: {name}, {vram}',
  gpuNone: 'No NVIDIA graphics card found',
  gpuUnknown: 'Could not detect the graphics card',
  ram: 'Memory (RAM): {ram}',
  disk: 'Free disk space: {free}',
  diskUnknown: 'Could not read the free disk space',
  toDownload: 'What she needs',
  voiceToggle: 'Talk to her by holding the ` key',
  modelLabel: 'Her mind',
  modelBig: 'Full',
  modelSmall: 'Small',
  modelHint: 'Small is for weaker PCs. It understands requests worse.',
  part_ollama: 'Ollama, runs her on this PC',
  part_model: 'Her mind',
  part_voice: 'Voice module',
  'part_whisper-small': 'Hearing (fast)',
  'part_whisper-medium': 'Hearing',
  present: 'already here',
  doneItem: 'done',
  total: 'Total download: {size}',
  part_of: '{done} of {total}',
  nothingToDownload: 'Nothing to download.',
  'warn_no-nvidia': 'No NVIDIA graphics card: she will answer slower, so her small mind is selected.',
  'warn_small-gpu': 'The graphics card has less than 6 GB of memory, so her small mind is selected.',
  'warn_gpu-unknown': 'Could not detect the graphics card. If she answers slowly, pick her small mind.',
  'warn_low-ram': 'Less than 8 GB of RAM: her small mind is selected, and it may still be slow.',
  blocked: 'Not enough disk space: free up {size} more.',
  later: 'Later',
  close: 'Close',
  closeNote: 'You can close this and finish later.',
  start: 'Start',
  apply: 'Apply',
  retry: 'Retry',
  stop: 'Stop',
  ollamaSite: 'Download Ollama manually',
  cancelled: 'stopped',
  phase_downloading: 'downloading',
  phase_installing: 'installing (Windows may ask for permission)',
  phase_starting: 'starting',
  phase_uv: 'downloading the Python installer',
  phase_python: 'installing Python',
  phase_packages: 'installing packages (this takes a while)',
  finished: 'All set! Hold ` and talk, or double-click Mochi to type.',
  finishedNoVoice: 'All set! Double-click Mochi to type.',
  restart: 'Restart Mochi',
  restartManual: 'Restart Mochi (npm run dev) to turn the voice on.'
};

export type TextKey = keyof typeof ru;
export const TEXTS: Record<Lang, Record<TextKey, string>> = { ru, en };

/** The text with its {placeholders} filled. */
export function t(lang: Lang, key: TextKey, vars: Record<string, string> = {}): string {
  return TEXTS[lang][key].replace(/\{(\w+)\}/g, (m, name: string) => vars[name] ?? m);
}
