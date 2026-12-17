// Texts of the first-setup window, in Russian and English (by the system language).
// {name} placeholders are filled by the view model.

export type Lang = 'ru' | 'en';

export function pickLang(locale: string): Lang {
  return /^ru\b/i.test(locale) ? 'ru' : 'en';
}

const ru = {
  title: 'Первая настройка Mochi',
  checking: 'Проверяю компьютер…',
  yourPc: 'Ваш компьютер',
  gpuNvidia: 'Видеокарта: {name}, {vram}',
  gpuNone: 'Видеокарта NVIDIA не найдена',
  gpuUnknown: 'Видеокарту определить не удалось',
  ram: 'Оперативная память: {ram}',
  disk: 'Свободно на диске: {free}',
  diskUnknown: 'Сколько свободно на диске, узнать не удалось',
  toDownload: 'Будет скачано',
  voiceToggle: 'Голос: говорить с ней, удерживая клавишу `',
  modelLabel: 'Модель',
  modelBig: 'обычная (лучше отвечает и выполняет просьбы)',
  modelSmall: 'поменьше (для слабых компьютеров, команды понимает хуже)',
  part_ollama: 'Ollama (запускает модель)',
  part_model: 'Модель {name}',
  part_voice: 'Голосовой модуль',
  'part_whisper-small': 'Распознавание речи (быстрое)',
  'part_whisper-medium': 'Распознавание речи (точное)',
  present: 'уже есть',
  waiting: 'ждёт',
  doneItem: 'готово',
  total: 'Всего скачать: {size}',
  nothingToDownload: 'Скачивать ничего не нужно.',
  'warn_no-nvidia': 'Видеокарты NVIDIA нет: ответы будут медленнее, поэтому выбрана модель поменьше.',
  'warn_small-gpu': 'У видеокарты меньше 6 ГБ памяти: выбрана модель поменьше.',
  'warn_gpu-unknown': 'Видеокарту определить не удалось. Если ответы будут медленными, выберите модель поменьше.',
  'warn_low-ram': 'Оперативной памяти меньше 8 ГБ: выбрана модель поменьше, работать может медленно.',
  blocked: 'Не хватает места на диске: освободите ещё {size}.',
  later: 'Позже',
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
  title: 'Mochi first setup',
  checking: 'Checking your PC…',
  yourPc: 'Your PC',
  gpuNvidia: 'Graphics card: {name}, {vram}',
  gpuNone: 'No NVIDIA graphics card found',
  gpuUnknown: 'Could not detect the graphics card',
  ram: 'Memory (RAM): {ram}',
  disk: 'Free disk space: {free}',
  diskUnknown: 'Could not read the free disk space',
  toDownload: 'To download',
  voiceToggle: 'Voice: talk to her by holding the ` key',
  modelLabel: 'Model',
  modelBig: 'standard (better replies and commands)',
  modelSmall: 'smaller (for weaker PCs, worse at commands)',
  part_ollama: 'Ollama (runs the model)',
  part_model: 'Model {name}',
  part_voice: 'Voice module',
  'part_whisper-small': 'Speech recognition (fast)',
  'part_whisper-medium': 'Speech recognition (accurate)',
  present: 'already installed',
  waiting: 'waiting',
  doneItem: 'done',
  total: 'Total download: {size}',
  nothingToDownload: 'Nothing to download.',
  'warn_no-nvidia': 'No NVIDIA graphics card: replies will be slower, so the smaller model is selected.',
  'warn_small-gpu': 'The graphics card has less than 6 GB of memory: the smaller model is selected.',
  'warn_gpu-unknown': 'Could not detect the graphics card. If replies are slow, pick the smaller model.',
  'warn_low-ram': 'Less than 8 GB of RAM: the smaller model is selected, and things may be slow.',
  blocked: 'Not enough disk space: free up {size} more.',
  later: 'Later',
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
