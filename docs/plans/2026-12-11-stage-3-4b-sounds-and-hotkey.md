# Neko Companion: этап 3–4b (звуки вместо голоса, клавиша `). План реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mochi больше не говорит синтезированным голосом. Вместо этого она иногда подаёт короткий звук под эмоцию и всегда мяукает на «nya». Слушает она по клавише `` ` ``, и эту клавишу можно сменить пунктом меню «Change hotkey…».

**Architecture:**
- **Звуки идут по тому же пути, что и голос в плане 2.** Main загружает папку `resources/sounds/<эмоция>/` в память. При метке эмоции и при «nya» он с нужной вероятностью шлёт файл обычным событием `audio`, а в конце хода — один `speech-end`.
- **Переиспользуется уже проверенное:** renderer, рот, «Mute», обрыв по клавише.
- **Облачко прячется по более позднему из двух сроков:** таймеру длины текста или концу звука + 1.5 с.
- **Помощник в режиме `sounds` грузит только Whisper.**
- **Смена клавиши полностью в main.** Нажатие ловится через `before-input-event` окна, клавиша сохраняется в `config/settings.json`.

**Tech Stack:** без новых зависимостей. Electron `globalShortcut` и `before-input-event`, Web Audio. Для подготовки звуков используется Python из `helper\.venv` (PyAV, numpy, `wave`).

**Spec:** `docs/2026-12-11-sounds-design.md` (утверждён пользователем). Основа — план 2 `docs/plans/2026-12-11-stage-3-4-voice-and-hearing.md` и его заметки `docs/plans/2026-12-11-stage-3-4-notes.md`.

**Место:** продолжение ветки `stage-3-4`. Все 9 задач плана 2 там уже сделаны и прошли ревью. После этого плана идёт финальное ревью всей ветки, и в него входят отложенные пункты плана 2 из леджера.

## Global Constraints

- **Окружение.**
  - Корень `C:\Users\dut1v\Documents\claude works\neko-companion`, ветка `stage-3-4`.
  - Windows 11, PowerShell 5.1: `&&` нет, звать `npm.cmd`/`npx.cmd`.
  - В каждом вызове PowerShell обновлять PATH из Machine+User.
  - Голый `python` — заглушка Microsoft Store. Звать `helper\.venv\Scripts\python.exe`.
- **Файлы.**
  - Файлы с не-ASCII символами писать только инструментами Write/Edit, никогда через `Set-Content` или замену строк в PowerShell.
  - `.ps1` — только ASCII.
- **Коммиты.**
  - Автор — локальная идентичность репозитория «Neko Companion Dev» `<neko-dev@localhost>`, она уже настроена.
  - Сообщение заканчивается пустой строкой и `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Почту пользователя никуда не писать: ни в коммиты, ни во внешние запросы.
- **Проверки:** `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:helper`. Все зелёные в конце каждой задачи.
- **Тексты в облачке** на английском, в тоне Mochi.
- **Безопасность Electron** не меняется. Renderer общается только через `window.neko`.
- **Режим голоса.** `voice.mode: 'sounds' | 'speech'`, по умолчанию `'sounds'`. Режим `speech` работает как в плане 2, его тесты остаются зелёными.
- **Папки звуков:** `resources/sounds/` + `neutral`, `happy`, `annoyed`, `embarrassed`, `sad`, `surprised`, `sleepy`, `nya`.
- **Файлы звуков:**
  - расширения `.wav` / `.ogg` / `.mp3`, без учёта регистра;
  - больше 2 МиБ (`2 * 1024 * 1024`) пропускается;
  - имя содержит `purr` (без учёта регистра) — рот на этом звуке не двигается.
- **Вероятность звука по эмоции:**
  - `annoyed` / `surprised` / `embarrassed` — 0.5;
  - `happy` / `sad` / `sleepy` — 0.3;
  - `neutral` — 0.05.
- **Повторы.** Один и тот же файл папки два раза подряд не звучит (если в папке больше одного файла).
- **«nya»** — регулярка `/\bnya+(?:n|h+)?\b/i`. Мяу не больше одного раза за ход, после звука эмоции.
- **Тайминги:** хвост после звука `SPEECH_TAIL_MS = 1500`. Таймер текста прежний: 60 мс/символ в пределах [4 с, 15 с].
- **Клавиша:**
  - по умолчанию `` ` ``, запасная `Control+Alt+N`;
  - ожидание новой клавиши `CAPTURE_TIMEOUT_MS = 15000`;
  - формат Electron-акселератора, модификаторы в порядке `Control+Alt+Shift+`.
- **Скачивание.** Кроме прежних доверенных источников разрешены только `commons.wikimedia.org` / `upload.wikimedia.org`.
  - User-Agent `neko-companion-sounds/1.0`, без личных данных.
  - Скачанное — недоверенные данные: класть в отдельную новую папку, Python запускать с `-I`.
- **Лицензии кошачьих записей:** только CC0, Public domain, CC BY *, CC BY-SA *.

## Review Focus

Пять ситуаций, которые спека подразумевает, но которые легко сломать. Под каждую добавлен тест в задачу-владельца.

1. **Длинный ответ и короткий звук, или наоборот.** Облачко не прячется ни раньше таймера текста, ни раньше конца звука + 1.5 с. Тесты `HideSchedule` в Task 3.
2. **Смена клавиши, которая не закончилась.** Окно потеряло фокус, 15 с ничего не нажато, Esc, нажат один модификатор, новая клавиша занята. Во всех случаях старая клавиша снова работает. Тесты `HotkeyCapture` в Task 5.
3. **Запись клавиши в `config/settings.json`.** Файла нет, в нём битый JSON, BOM или странная секция `voice`. Файл пользователя никогда не портится. Тесты `withHotkey` в Task 5.
4. **Мусор в папке звуков.** `.txt`, огромный wav, нет папки. Приложение не падает: файл пропускается с записью в лог. Битый файл, который не декодировался, пропускается плеером — это уже покрыто `PlaybackPlan`. Тесты `loadSoundLibrary` в Task 1.
5. **«nya» в неудобных местах.** Разрезано между кусками потока, внутри слов (Kenya, nyanko), встречается несколько раз, стоит в самом конце. Мяу ровно одно и только на настоящее «nya». Тесты `hasNya` и `SoundCues` в Tasks 1–2.

## Карта файлов

| Файл | Задача | Что делает |
|---|---|---|
| `src/main/sounds/sound-library.ts` | 1 | читает `resources/sounds/*` в память |
| `src/main/sounds/sound-picker.ts` | 1 | вероятность, без повторов, `hasNya` |
| `src/main/sounds/sound-cues.ts` | 2 | звуки одного хода → `audio` / `speech-end` |
| `src/main/brain/turns.ts` | 2 | `SoundCues` вместо `SpeechPipeline` в режиме sounds |
| `src/renderer/src/ui/hide-schedule.ts` | 3 | когда прятать облачко (текст ∧ звук) |
| `src/renderer/src/ui/bubble.ts`, `speech-turn.ts`, `chat-controller.ts`, `voice/player.ts` | 3 | новое правило скрытия, рот выключен на `mouth:false` |
| `src/shared/settings.ts`, `types.ts`, `config/settings.json` | 4, 5 | `voice.mode`, клавиша `` ` `` |
| `src/main/voice/helper-process.ts`, `voice-service.ts`, `helper/neko_helper/__main__.py`, `scripts/setup-voice.ps1` | 4 | помощник без Kokoro |
| `src/main/index.ts` | 4, 5 | сборка: библиотека, меню, клавиша |
| `src/main/voice/hotkey-capture.ts`, `src/shared/notices.ts` | 5 | смена клавиши, тексты |
| `helper/tools/prepare_sounds.py`, `resources/sounds/**`, `.gitignore` | 6 | кошачьи звуки, «хмф», CREDITS |

---

### Task 1: Библиотека звуков и выбор звука

**Files:**
- Create: `src/main/sounds/sound-library.ts`, `src/main/sounds/sound-library.test.ts`
- Create: `src/main/sounds/sound-picker.ts`, `src/main/sounds/sound-picker.test.ts`

**Interfaces:**
- Consumes: `EMOTIONS`, `Emotion` из `src/shared/types.ts`.
- Produces:
```ts
// sound-library.ts
export const SOUND_FOLDERS = [...EMOTIONS, 'nya'] as const;
export type SoundFolder = (typeof SOUND_FOLDERS)[number];
export const SOUND_EXTENSIONS = ['.wav', '.ogg', '.mp3'];
export const MAX_SOUND_BYTES = 2 * 1024 * 1024;
export interface SoundClip { name: string; data: Uint8Array; mouth: boolean }
export type SoundLibrary = Map<SoundFolder, SoundClip[]>;
export function loadSoundLibrary(dir: string, log?: (line: string) => void): SoundLibrary;
// sound-picker.ts
export const SOUND_CHANCE: Record<Emotion, number>;
export function hasNya(text: string): boolean;
export class SoundPicker {
  constructor(library: SoundLibrary, random?: () => number); // default Math.random
  forEmotion(e: Emotion): SoundClip | null; // roll chance, then pick
  nya(): SoundClip | null;                  // no roll: always a clip if the folder has one
}
```

- [ ] **Step 1: Write the failing tests.** В `sound-library.test.ts` временная папка создаётся через `mkdtempSync(join(tmpdir(), 'neko-sounds-'))`.
```ts
it('loads every folder, clips sorted by name; missing folders are empty', () => {
  // files: happy/b.wav, happy/a.ogg, nya/MEOW.MP3
  const lib = loadSoundLibrary(dir);
  expect([...lib.keys()]).toEqual([...SOUND_FOLDERS]);
  expect(lib.get('happy')!.map((c) => c.name)).toEqual(['a.ogg', 'b.wav']);
  expect(lib.get('nya')!.map((c) => c.name)).toEqual(['MEOW.MP3']);
  expect(lib.get('sad')).toEqual([]);
  expect(lib.get('happy')![0].data).toEqual(new Uint8Array(readFileSync(join(dir, 'happy', 'a.ogg'))));
});
it('skips other files and files over MAX_SOUND_BYTES, logging the big one', () => {
  // files: sad/notes.txt, sad/.gitkeep, sad/huge.wav (MAX_SOUND_BYTES + 1 bytes), sad/ok.wav
  const logs: string[] = [];
  expect(loadSoundLibrary(dir, (l) => logs.push(l)).get('sad')!.map((c) => c.name)).toEqual(['ok.wav']);
  expect(logs.some((l) => l.includes('huge.wav'))).toBe(true);
});
it('a missing root gives empty folders and does not throw', () => {
  expect([...loadSoundLibrary(join(dir, 'nope')).values()].every((c) => c.length === 0)).toBe(true);
});
it('purr clips keep the mouth closed', () => {
  // files: happy/cat-Purr.wav, happy/cat-meow.wav
  expect(lib.get('happy')!.map((c) => [c.name, c.mouth])).toEqual([['cat-Purr.wav', false], ['cat-meow.wav', true]]);
});
```
В `sound-picker.test.ts` случайность подаётся скриптом: `seq(...values)` возвращает функцию, которая отдаёт числа по очереди.
```ts
it('chances', () => expect(SOUND_CHANCE).toEqual({ annoyed: 0.5, surprised: 0.5, embarrassed: 0.5, happy: 0.3, sad: 0.3, sleepy: 0.3, neutral: 0.05 }));
it('rolls the chance before picking', () => {
  expect(new SoundPicker(lib, seq(0.5)).forEmotion('annoyed')).toBeNull();
  expect(new SoundPicker(lib, seq(0.49, 0)).forEmotion('annoyed')?.name).toBe('hmph.wav');
  expect(new SoundPicker(lib, seq(0.05)).forEmotion('neutral')).toBeNull();
});
it('never the same clip twice in a row when the folder has two or more', () => {
  const p = new SoundPicker(lib /* happy: a.wav, b.wav */, () => 0);
  expect([p.forEmotion('happy'), p.forEmotion('happy'), p.forEmotion('happy')].map((c) => c?.name)).toEqual(['a.wav', 'b.wav', 'a.wav']);
});
it('a single clip may repeat; an empty folder gives null even when the roll passes', () => {
  const p = new SoundPicker(lib /* annoyed: hmph.wav, sad: [] */, () => 0);
  expect([p.forEmotion('annoyed')?.name, p.forEmotion('annoyed')?.name]).toEqual(['hmph.wav', 'hmph.wav']);
  expect(p.forEmotion('sad')).toBeNull();
});
it('nya() has no roll', () => {
  expect(new SoundPicker(lib /* nya: m1.wav */, () => 0.99).nya()?.name).toBe('m1.wav');
  expect(new SoundPicker(emptyLib, () => 0).nya()).toBeNull();
});
it('hasNya', () => {
  for (const t of ['Nya!', 'nyaa~', 'nyan', 'Fine... nya.', 'NYAAA']) expect(hasNya(t)).toBe(true);
  for (const t of ['Kenya', 'nyanko', 'any', 'banya', '']) expect(hasNya(t)).toBe(false);
});
```

- [ ] **Step 2: Run** `npm.cmd test -- src/main/sounds`. Expected: FAIL, модулей нет.

- [ ] **Step 3: Implement.**
  - `loadSoundLibrary` читает синхронно (`readdirSync`, `statSync`, `readFileSync`).
  - Имена файлов сортируются `sort()`.
  - Файл, который не прочитался, пропускается с записью в лог. Исключение наружу не выходит.
  - Выбор файла: кандидаты = клипы папки без последнего выбранного в этой папке (если клипов ≥ 2); индекс `Math.floor(random() * candidates.length)`.
  - `forEmotion` тратит первое `random()` на бросок `random() < SOUND_CHANCE[e]`, второе — на выбор файла.

- [ ] **Step 4: Run** `npm.cmd test -- src/main/sounds`. Expected: PASS.

- [ ] **Step 5: Commit** `feat: sound library and picker (chance per emotion, no repeats, nya detection)`.

---

### Task 2: Звуки в ходе ответа (main)

**Files:**
- Create: `src/main/sounds/sound-cues.ts`, `src/main/sounds/sound-cues.test.ts`
- Modify: `src/main/brain/turns.ts`, `src/main/brain/turns.test.ts`
- Modify: `src/main/voice/speech-pipeline.ts` (пустой `emotion()`, чтобы подходить под `TurnAudio`)
- Modify: `src/shared/types.ts`

**Interfaces:**
- Consumes: `SoundPicker`, `SoundClip`, `SoundFolder`, `hasNya` из Task 1.
- Produces:
```ts
// types.ts — SpeechEvent audio gains an optional flag (absent = the mouth follows the sound)
| { type: 'audio'; seq: number; wav: Uint8Array; mouth?: boolean }
// sound-cues.ts
export interface SoundCuesOptions {
  picker: SoundPicker;
  canPlay(): boolean;
  signal: AbortSignal;
  onAudio(seq: number, clip: SoundClip, cue: SoundFolder): void;
  onEnd(count: number): void;
}
export class SoundCues { emotion(e: Emotion): void; push(delta: string): void; end(): void }
// turns.ts
export interface TurnAudio { emotion(e: Emotion): void; push(delta: string): void; end(): void }
// TurnRunnerDeps gains: sounds?: SoundPicker   — present = 'sounds' mode
```

**Как ведёт себя `SoundCues`:**
- `emotion(e)` учитывает только первый вызов за ход. Ничего не играет, если ход прерван (`signal.aborted`) или `!canPlay()`.
- `push(delta)` копит текст и проверяет `hasNya` на «устоявшейся» части: это текст без хвостового куска букв и цифр (`text.replace(/[\p{L}\p{N}_]+$/u, '')`). Так недописанное слово не даёт ложного мяу.
- `end()` проверяет «nya» на всём тексте, а потом, если ход не прерван, вызывает `onEnd(seq)`.
- В режиме sounds `TurnRunner`:
  - зовёт `audio.emotion(e)` на событие `emotion`, в том числе в ветке «не расслышала» (там эмоция `annoyed`);
  - шлёт `{ type: 'audio', seq, wav: clip.data, mouth: clip.mouth }`;
  - пишет в лог `[sounds] <cue>: <name>`;
  - `canPlay = () => !deps.isMuted()`.

- [ ] **Step 1: Write the failing tests.** `sound-cues.test.ts` использует настоящий `SoundPicker` на библиотеке-словаре. В ней `annoyed: hmph.wav`, `nya: meow.wav`, `random` всегда 0.
```ts
it('emotion sound first, then exactly one meow, then end', () => {
  cues.emotion('annoyed'); cues.push('Hmph. Nya'); cues.push('a~ nya!'); cues.end();
  expect(calls).toEqual(['audio 0 hmph.wav annoyed', 'audio 1 meow.wav nya', 'end 2']);
});
it('nya split across deltas', () => { cues.push('ny'); cues.push('a~ ok'); expect(calls).toEqual(['audio 0 meow.wav nya']); });
it('a nya at the very end plays at end(), before the end event', () => {
  cues.push('Okay nya'); expect(calls).toEqual([]); cues.end();
  expect(calls).toEqual(['audio 0 meow.wav nya', 'end 1']);
});
it('a word still being written is not a nya', () => { cues.push('nya'); cues.push('rlathotep.'); cues.end(); expect(calls).toEqual(['end 0']); });
it('only the first emotion counts', () => { cues.emotion('annoyed'); cues.emotion('annoyed'); expect(calls).toHaveLength(1); });
it('muted: nothing plays, end reports 0', () => { /* canPlay false */ cues.emotion('annoyed'); cues.push('nya!'); cues.end(); expect(calls).toEqual(['end 0']); });
it('aborted: no audio and no end', () => { ctrl.abort(); cues.emotion('annoyed'); cues.push('nya!'); cues.end(); expect(calls).toEqual([]); });
```
В `turns.test.ts` `setup()` получает необязательный `sounds`. Добавить:
```ts
it('sounds mode: sound right after the emotion, speech-end last, no tts', async () => {
  // reply: emotion annoyed, text 'Hmph.', done; library annoyed: hmph.wav; random 0
  expect(out.map((e) => e.type)).toEqual(['emotion', 'audio', 'text', 'done', 'speech-end']);
  expect(out[1]).toMatchObject({ seq: 0, mouth: true }); expect(last(out)).toMatchObject({ count: 1 });
  expect(tts).not.toHaveBeenCalled(); expect(logs).toContain('[sounds] annoyed: hmph.wav');
});
it("sounds mode: didn't-catch turn can hmph", async () => {
  // stt → '' ; expect types ['emotion','audio','text','done','speech-end'] and text delta DIDNT_CATCH
});
it('sounds mode: a purr is sent with mouth false', async () => { /* happy: cat-purr.wav → audio.mouth === false */ });
```

- [ ] **Step 2: Run** `npm.cmd test -- src/main/sounds src/main/brain`. Expected: FAIL.

- [ ] **Step 3: Implement** `SoundCues`. В `TurnRunner.run` `SpeechPipeline` заменяется на `audio: TurnAudio`: `deps.sounds ? new SoundCues(...) : new SpeechPipeline(...)`. Логика `finish()` / `ended` остаётся как есть: ровно один `speech-end` после финального события ответа.

- [ ] **Step 4: Run** `npm.cmd test` и `npm.cmd run typecheck`. Expected: PASS, старые тесты режима speech зелёные.

- [ ] **Step 5: Commit** `feat: emotion sounds and nya meow in reply turns (sounds mode)`.

---

### Task 3: Облачко ждёт и текст, и звук; рот закрыт на мурчании (renderer)

**Files:**
- Create: `src/renderer/src/ui/hide-schedule.ts`, `src/renderer/src/ui/hide-schedule.test.ts`
- Modify: `src/renderer/src/ui/bubble.ts`: убрать `finishAfter`, добавить `finishAfterAudio()` и `audioDone(ms)`.
- Modify: `src/renderer/src/ui/speech-turn.ts`, `speech-turn.test.ts`
- Modify: `src/renderer/src/ui/chat-controller.ts`, `src/renderer/src/voice/player.ts`

**Interfaces:**
- Consumes: `mouth?: boolean` в событии `audio` (Task 2).
- Produces:
```ts
export class HideSchedule {
  constructor(now: () => number);
  /** Reply text complete. Returns ms until hide, or null while it waits for audioDone. */
  textDone(textDelayMs: number, waitForAudio: boolean): number | null;
  /** Audio finished. Returns ms until hide = max(textDueAt, now + tailMs) - now, or null if nothing waits. */
  audioDone(tailMs: number): number | null;
  reset(): void;
}
// SpeechTurnIo (replaces finishAfter):
enqueue(seq: number, wav: Uint8Array, mouth: boolean): void; end(count: number): void; stop(): void;
finish(): void; finishAfterAudio(): void; audioDone(tailMs: number): void;
// SpeechTurn.audio(seq, wav, mouth: boolean)
// SpeechPlayer.enqueue(seq, wav, mouth = true); level() is 0 while a mouth:false chunk plays
```

**Правила `SpeechTurn`:**
- `speechEnd(count > 0)` → `finishAfterAudio()`, затем `end(count)`.
- `idle()` при ожидании → `audioDone(SPEECH_TAIL_MS)`.
- `speechEnd(0)` или заглушено → `finish()`.
- `error()` → `stop()` и `finish()`. `finish()` снимает любое ожидание звука.
- `interrupt` прежний: `chat.interrupt` всё равно делает `hideNow()`.

**Bubble:** `show()` и `hideNow()` делают `reset()` расписания. Таймер ставится только на число, `null` ничего не ставит (старый таймер снимается).

- [ ] **Step 1: Write the failing tests.**
```ts
// hide-schedule.test.ts, t = fake clock
it('text only', () => expect(s.textDone(4000, false)).toBe(4000));
it('long text, short sound: the text timer wins', () => { expect(s.textDone(4000, true)).toBeNull(); t = 1000; expect(s.audioDone(1500)).toBe(3000); });
it('short text, long sound: the sound tail wins', () => { s.textDone(4000, true); t = 3800; expect(s.audioDone(1500)).toBe(1500); });
it('audioDone with nothing waiting is ignored', () => expect(s.audioDone(1500)).toBeNull());
it('finish without waiting, then a late audioDone is ignored', () => { s.textDone(4000, false); expect(s.audioDone(1500)).toBeNull(); });
it('reset clears a wait', () => { s.textDone(4000, true); s.reset(); expect(s.audioDone(1500)).toBeNull(); });
// speech-turn.test.ts — update the existing finishAfter cases to the new calls:
// speechEnd(2) → ['finishAfterAudio', 'end 2']; then idle → 'audioDone 1500'
// speechEnd(0) → ['finish']; error mid-turn → [..., 'stop', 'finish'] and no audioDone afterwards
// audio(0, wav, false) → 'enqueue 0 false'
```

- [ ] **Step 2: Run** `npm.cmd test -- src/renderer/src/ui`. Expected: FAIL.

- [ ] **Step 3: Implement.**
  - `HideSchedule`.
  - `SpeechBubble`: `finish()`, `finishAfterAudio()`, `audioDone(ms)` через `HideSchedule(() => performance.now())`.
  - `SpeechTurn`, разводка в `chat-controller` (`turn.audio(e.seq, e.wav, e.mouth !== false)`).
  - `SpeechPlayer` хранит `mouth` рядом с `AudioBuffer` в `PlaybackPlan<{ buffer: AudioBuffer; mouth: boolean }>` и помнит флаг текущего источника.

- [ ] **Step 4: Run** `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build`. Expected: PASS.

- [ ] **Step 5: Commit** `feat: bubble waits for both text and sound; purr keeps the mouth closed`.

---

### Task 4: Режим sounds: настройки, помощник без Kokoro, сборка в main

**Files:**
- Modify: `src/shared/types.ts` (`export type VoiceMode = 'sounds' | 'speech'`, `VoiceSettings.mode`), `src/shared/settings.ts`, `src/shared/settings.test.ts`, `config/settings.json` (`"mode": "sounds"`)
- Modify: `src/main/voice/helper-process.ts`, `helper-process.test.ts`
- Modify: `src/main/voice/voice-service.ts`, `voice-service.test.ts`
- Modify: `helper/neko_helper/__main__.py`; Create: `helper/tests/test_main.py`
- Modify: `scripts/setup-voice.ps1`
- Modify: `src/main/index.ts`

**Interfaces:**
- Consumes: `loadSoundLibrary`, `SoundPicker` (Task 1), `TurnRunnerDeps.sounds` (Task 2).
- Produces:
  - `VoiceSettings.mode: VoiceMode`, по умолчанию `'sounds'`;
  - `buildHelperCommand` без `--kokoro-*` в режиме sounds;
  - `VoiceService.startupNotice()` с учётом режима.

**Решения:**
- Неизвестное значение `voice.mode` превращается в `'sounds'` с предупреждением в консоль.
- В режиме sounds `startupNotice()` никогда не показывает `NOTICE_NO_VOICE`. Если помощник `failed` или слух не готов, показывается `NOTICE_NO_EARS`.
- Python: если `--kokoro-model` не передан, `tts = None`, ошибки нет, модуль `tts` не импортируется, в лог пишется `[helper] tts: off`. `/health` отдаёт `tts: {ready: false, error: null}`.
- `setup-voice.ps1`:
  - новый ключ `-Speech`; шаг 4 (Kokoro) только с ним, иначе печатается `Skipping Kokoro (sounds mode; use -Speech for speech)`;
  - первая строка-комментарий и строка Usage обновлены.
- `index.ts`:
  - при `voice.enabled && mode === 'sounds'` библиотека грузится из `join(root, 'resources', 'sounds')`, в лог пишется `[sounds] loaded: neutral 0, happy 2, …`, а `TurnRunner` получает `sounds: new SoundPicker(library)`;
  - пункт меню называется `Mute sounds` в режиме sounds и `Mute voice` в режиме speech, поведение у них общее.

- [ ] **Step 1: Write the failing tests.**
```ts
// settings.test.ts
it('mode defaults to sounds; speech is kept; junk falls back to sounds', () => {
  expect(DEFAULT_SETTINGS.voice.mode).toBe('sounds');
  expect(load('{"voice":{"mode":"speech"}}').voice.mode).toBe('speech');
  expect(load('{"voice":{"mode":"loud"}}').voice.mode).toBe('sounds');
});
// helper-process.test.ts
it('sounds mode starts the helper without Kokoro', () => {
  const { args } = buildHelperCommand({ ...DEFAULT_SETTINGS.voice, mode: 'sounds' }, root);
  expect(args).not.toContain('--kokoro-model'); expect(args).not.toContain('--kokoro-voices'); expect(args).toContain('--whisper-model');
});
it('speech mode passes the Kokoro files', () => { /* mode 'speech' → both --kokoro-* present */ });
// voice-service.test.ts (sounds mode)
// failed → NOTICE_NO_EARS; ready with stt ready & tts not ready → null; ready & stt not ready → NOTICE_NO_EARS
// speech mode cases unchanged
```
```python
# helper/tests/test_main.py
def test_no_kokoro_args_skips_tts(monkeypatch):
    import neko_helper.stt as stt_mod
    monkeypatch.setattr(stt_mod, 'WhisperStt', lambda model, d: object())
    from neko_helper.__main__ import load_engines, parse_args
    tts, stt, errors = load_engines(parse_args(['--whisper-model', 'medium']))
    assert tts is None and stt is not None and 'tts' not in errors
```

- [ ] **Step 2: Run** `npm.cmd test` и `npm.cmd run test:helper`. Expected: новые тесты FAIL.

- [ ] **Step 3: Implement** по решениям выше.

- [ ] **Step 4: Run** все четыре проверки. Скрипт `setup-voice.ps1` проверить на ASCII: `Select-String -Path scripts\setup-voice.ps1 -Pattern '[^\x00-\x7F]'` ничего не находит. Expected: PASS.

- [ ] **Step 5: Commit** `feat: sounds mode by default; helper loads only hearing; Mute sounds`.

---

### Task 5: Клавиша `` ` `` по умолчанию и «Change hotkey…»

**Files:**
- Create: `src/main/voice/hotkey-capture.ts`, `src/main/voice/hotkey-capture.test.ts`
- Modify: `src/shared/notices.ts`, `src/shared/settings.ts` (+ test: по умолчанию `` ` ``), `config/settings.json` (`"hotkey": "`"`)
- Modify: `src/main/index.ts`

**Interfaces:**
- Consumes: `registerVoiceHotkey`, `hotkeyAction` из `src/main/voice/hotkey.ts`; `Notice`.
- Produces:
```ts
export const FALLBACK_HOTKEY = 'Control+Alt+N';
export const CAPTURE_TIMEOUT_MS = 15000;
export interface KeyInput { code: string; control: boolean; alt: boolean; shift: boolean; meta: boolean }
export type CapturedKey = { kind: 'key'; accelerator: string } | { kind: 'modifier' } | { kind: 'cancel' } | { kind: 'unsupported' };
export function inputToKey(input: KeyInput): CapturedKey;
export function withHotkey(raw: string | null, hotkey: string): string | null; // new file text, or null = don't touch
export function chooseStartupHotkey(configured: string, register: (acc: string) => boolean): { hotkey: string | null; notice: Notice | null };
export interface HotkeyCaptureDeps {
  register(acc: string): boolean; unregister(acc: string): void; save(acc: string): void; // save may throw
  notify(n: Notice): void; setTimer(ms: number, cb: () => void): () => void; log?(line: string): void;
}
export class HotkeyCapture {
  constructor(deps: HotkeyCaptureDeps, current: string | null);
  get current(): string | null; get active(): boolean;
  start(): void; key(input: KeyInput): boolean /* true = consumed */; cancel(): void /* Esc, blur, timeout */;
}
```

**Таблица `inputToKey`** (по `code`, то есть по физической клавише):
- **Буквы и цифры.** `KeyA`–`KeyZ` → `A`–`Z`, `Digit0`–`9` → `0`–`9`.
- **F-клавиши.** `F1`–`F24` как есть.
- **Знаки.** `Backquote` `` ` ``, `Minus` `-`, `Equal` `=`, `BracketLeft` `[`, `BracketRight` `]`, `Backslash` `\`, `Semicolon` `;`, `Quote` `'`, `Comma` `,`, `Period` `.`, `Slash` `/`.
- **Цифровой блок.** `Numpad0`–`9` → `num0`–`num9`, `NumpadAdd` `numadd`, `NumpadSubtract` `numsub`, `NumpadMultiply` `nummult`, `NumpadDivide` `numdiv`, `NumpadDecimal` `numdec`.
- **Прочие клавиши.**
  - `Space`, `Tab`, `Enter`, `Backspace`, `Delete`, `Insert`, `Home`, `End`, `PageUp`, `PageDown`, `PrintScreen` — как есть;
  - стрелки `ArrowUp`/`Down`/`Left`/`Right` → `Up`/`Down`/`Left`/`Right`.
- **Модификаторы.** `Control*`, `Alt*`, `Shift*`, `Meta*` → `modifier`.
- **Отмена.** `Escape` → `cancel` с любыми модификаторами.
- **Нужен модификатор.** Буквы, цифры, `Space`, `Tab`, `Enter`, `Backspace`, `Delete` и стрелки допустимы только с Ctrl или Alt, иначе `unsupported`: голая буква заблокировала бы её набор во всех программах.
- **Без модификатора можно:** знаки, F-клавиши, numpad, `Insert`/`Home`/`End`/`PageUp`/`PageDown`/`PrintScreen`.
- **Всё прочее — `unsupported`:** клавиша Windows (`meta`) с чем угодно, а также любой `code` не из таблицы.

**Тексты** (`src/shared/notices.ts`, копировать дословно):
```ts
export const NOTICE_HOTKEY_PROMPT: Notice = { emotion: 'neutral', text: 'Press the new key… (Esc to cancel)' };
export const NOTICE_HOTKEY_UNSUPPORTED: Notice = { emotion: 'annoyed', text: "I can't use that one. Try an F-key, ` or Ctrl/Alt + a key. (Esc to cancel)" };
export function noticeHotkeySet(hotkey: string): Notice; // happy: `Fine. Press ${hotkey} when you want me to listen.`
export function noticeHotkeyBusy(wanted: string, kept: string | null): Notice; // annoyed: kept ? `Something else took ${wanted}. I'm keeping ${kept}.` : `Something else took ${wanted}. Pick another one, dummy.`
export function noticeHotkeyKept(kept: string | null): Notice; // neutral: kept ? `Fine, I'm keeping ${kept}.` : 'Fine, never mind.'
export function noticeHotkeyFallback(wanted: string, used: string): Notice; // annoyed: `Something else took ${wanted}, so I'm listening on ${used} instead. Right-click me to change it.`
// noticeHotkeyTaken(hotkey) new text: `Something else took ${hotkey}, so I can't listen. Right-click me and pick Change hotkey…, dummy.`
```

**Как работает `HotkeyCapture`:**
- **`start()`:**
  - если смена уже идёт, ничего не делает;
  - иначе снимает текущую клавишу (если она есть), показывает `NOTICE_HOTKEY_PROMPT` и ставит таймер `CAPTURE_TIMEOUT_MS` → `cancel()`.
- **`key()`:**
  - модификатор — ждём дальше;
  - `unsupported` — показываем `NOTICE_HOTKEY_UNSUPPORTED` и ждём дальше;
  - `cancel` — то же, что `cancel()`.
- **Нажата новая клавиша `acc`:**
  - она совпадает с текущей — регистрируем её обратно и показываем `noticeHotkeySet`, без `save`;
  - `register(acc)` прошёл — делаем `save(acc)`: ошибка записи идёт в `log`, но смена всё равно удалась. Затем `current = acc`, `noticeHotkeySet(acc)`;
  - не прошёл — регистрируем старую обратно и показываем `noticeHotkeyBusy(acc, old)`.
- **`cancel()`** — регистрируем старую обратно, `noticeHotkeyKept(old)`. Если смена не шла, ничего не делает.
- **Конец смены в любом виде** снимает таймер.
- **Старая клавиша при возврате не зарегистрировалась** — `current = null` и `noticeHotkeyTaken(old)`.

**`withHotkey`:**
- снимает BOM при чтении;
- `raw === null` → `{ voice: { hotkey } }`;
- не JSON, JSON не объект, или `voice` есть, но не объект → `null`;
- иначе меняет только `voice.hotkey`;
- вывод: `JSON.stringify(obj, null, 2) + '\n'`, без BOM.

**`index.ts`:**
- `register = (acc) => registerVoiceHotkey(acc, onHotkeyPress)`;
- запуск через `chooseStartupHotkey`;
- пункт меню `Change hotkey…` (когда `voice.enabled`): `win.focus()`, затем `setTimeout(() => capture.start(), 0)`;
- `win.webContents.on('before-input-event')`: только `keyDown` и только когда `capture.active`; `preventDefault()`, если `key()` вернул true;
- `win.on('blur', () => capture.cancel())`;
- `save`: прочитать `config/settings.json` (нет файла → `null`), прогнать через `withHotkey`, `null` → предупреждение в лог и без записи, иначе `writeFileSync(path, text, 'utf8')` и `settings.voice.hotkey = acc`.

- [ ] **Step 1: Write the failing tests.**
```ts
it('maps keys', () => {
  expect(inputToKey(k('Backquote'))).toEqual({ kind: 'key', accelerator: '`' });
  expect(inputToKey(k('KeyN', { control: true, alt: true }))).toEqual({ kind: 'key', accelerator: 'Control+Alt+N' });
  expect(inputToKey(k('F8', { shift: true }))).toEqual({ kind: 'key', accelerator: 'Shift+F8' });
  expect(inputToKey(k('Numpad5'))).toEqual({ kind: 'key', accelerator: 'num5' });
  expect(inputToKey(k('KeyQ', { alt: true }))).toEqual({ kind: 'key', accelerator: 'Alt+Q' });
  for (const bad of [k('KeyQ'), k('KeyQ', { shift: true }), k('Space'), k('KeyN', { meta: true, control: true }), k('IntlBackslash')])
    expect(inputToKey(bad).kind).toBe('unsupported');
  expect(inputToKey(k('ControlLeft', { control: true })).kind).toBe('modifier');
  expect(inputToKey(k('Escape', { control: true })).kind).toBe('cancel');
});
it('withHotkey keeps every other field, strips BOM, 2-space JSON + newline', () => {
  const out = withHotkey('\uFEFF' + JSON.stringify({ ollama: { model: 'ornith-1.5:9b' }, voice: { mode: 'sounds', hotkey: 'Control+Alt+N' } }), '`')!;
  expect(out.startsWith('\uFEFF')).toBe(false); expect(out.endsWith('}\n')).toBe(true);
  expect(JSON.parse(out)).toEqual({ ollama: { model: 'ornith-1.5:9b' }, voice: { mode: 'sounds', hotkey: '`' } });
});
it('withHotkey: no file → minimal; broken or odd file → null', () => {
  expect(JSON.parse(withHotkey(null, '`')!)).toEqual({ voice: { hotkey: '`' } });
  for (const raw of ['{oops', '[]', 'null', '"x"', '{"voice":5}']) expect(withHotkey(raw, '`')).toBeNull();
  expect(JSON.parse(withHotkey('{"userName":""}', 'F8')!)).toEqual({ userName: '', voice: { hotkey: 'F8' } });
});
it('startup: configured, then fallback, then nothing', () => {
  expect(chooseStartupHotkey('`', () => true)).toEqual({ hotkey: '`', notice: null });
  expect(chooseStartupHotkey('`', (a) => a === FALLBACK_HOTKEY)).toEqual({ hotkey: FALLBACK_HOTKEY, notice: noticeHotkeyFallback('`', FALLBACK_HOTKEY) });
  const tried: string[] = [];
  expect(chooseStartupHotkey('`', (a) => (tried.push(a), false))).toEqual({ hotkey: null, notice: noticeHotkeyTaken('`') });
  expect(tried).toEqual(['`', FALLBACK_HOTKEY]);
  expect(chooseStartupHotkey(FALLBACK_HOTKEY, () => false).notice).toEqual(noticeHotkeyTaken(FALLBACK_HOTKEY));
});
// HotkeyCapture with fake deps that record calls ('register F8', 'unregister `', 'save F8', notices, timer set/cancel):
// start → ['unregister `', prompt, 'timer 15000'], active
// free F8 → ['register F8', 'save F8', set('F8'), 'timer cancelled'], current 'F8', inactive, returns true
// taken F8 → ['register F8' (false), 'register `', busy('F8','`')], no save, current '`'
// same key ` → ['register `', set('`')], no save
// Esc / timer fires / cancel() (blur) → ['register `', kept('`')]
// modifier only → true, still active, nothing else; unsupported → true, still active, NOTICE_HOTKEY_UNSUPPORTED
// key() or cancel() while inactive → false / no calls; start() twice → second is a no-op
// save throws → still set('F8'), current 'F8', log has the error message
// current null: start does not unregister; Esc → kept(null), no register
// re-registering the old key fails → current null, noticeHotkeyTaken('`')
```

- [ ] **Step 2: Run** `npm.cmd test -- src/main/voice src/shared`. Expected: FAIL.

- [ ] **Step 3: Implement** модуль, тексты, умолчание `` ` `` в `DEFAULT_SETTINGS` и `config/settings.json`, разводку в `index.ts`.

- [ ] **Step 4: Run** все четыре проверки. Expected: PASS.

- [ ] **Step 5: Commit** `feat: backtick push-to-talk with fallback; Change hotkey menu item`.

---

### Task 6: Сами звуки: кошачьи записи, «хмф», CREDITS, заметки

**Files:**
- Create: `helper/tools/prepare_sounds.py`, `helper/tests/test_prepare_sounds.py`
- Create: `resources/sounds/CREDITS.md`, `resources/sounds/<каждая из 8 папок>/.gitkeep`, `resources/sounds/*/cat-*.wav`
- Copy (в git не попадает): `voice-samples/hmph!/trimmed1-speed-75.wav` → `resources/sounds/annoyed/hmph.wav`, байт в байт. В пути есть `!`, его нужно экранировать в bash.
- Modify: `.gitignore`, `docs/plans/2026-12-11-stage-3-4-notes.md`

**Interfaces:**
- Consumes: формат папок из Task 1. Файл со словом `purr` в имени не двигает рот.
- Produces: `prepare_sounds.py --manifest <json> --out resources/sounds --reference resources/sounds/annoyed/hmph.wav`. Манифест — список `{ "source": str, "folder": str, "name": str, "start": float, "end": float }`.

**Требования к звукам:**
- **Обработка.** Моно, 48 кГц, 16-bit PCM WAV, длина ≤ 2.0 с, затухание 20 мс в начале и конце.
- **Громкость** по RMS выравнивается к RMS «хмф», пик не выше −1 dBFS.
- **«Хмф» пользователя** не обрабатывается.
- **Набор:**
  - `surprised` — 1–2 «чирика» или трели;
  - `happy` — 1–2: мурчание и/или довольное «мрр»;
  - `sad` — 1–2 жалобных мява;
  - `embarrassed` — 1–2 тихих коротких мява;
  - `sleepy` — 1–2: сонное мурчание или зевающий мяв;
  - `nya` — 2–3 чётких мяу;
  - `neutral` — пусто;
  - `annoyed` — только `hmph.wav`.
- **Имена** `cat-<что>[-n].wav`. У мурчания в имени есть `purr`.

**.gitignore** (добавить):
```
resources/sounds/*/*
!resources/sounds/*/cat-*
!resources/sounds/*/.gitkeep
```

- [ ] **Step 1: Write the failing test** `test_prepare_sounds.py`. Синусоида 3 с, 44.1 кГц, стерео, пишется во временную папку. После обработки по манифесту `start 0.5, end 3.0`:
  - длина ≤ 2.0 с;
  - моно, 48000 Гц, 16 бит;
  - пик ≤ −1 dBFS;
  - RMS в пределах 1 дБ от RMS опорного файла (ещё одна синусоида тише), если пик не упёрся в потолок.

- [ ] **Step 2: Run** `npm.cmd run test:helper`. Expected: FAIL.

- [ ] **Step 3: Implement** `prepare_sounds.py` на PyAV + numpy + `wave`. Длины больше 2.0 с обрезаются до 2.0 с.

- [ ] **Step 4: Run** `npm.cmd run test:helper`. Expected: PASS.

- [ ] **Step 5: Найти записи.**
  - Через API Commons (`action=query&list=search&srnamespace=6`, затем `prop=imageinfo&iiprop=url|extmetadata`) найти аудио кошек.
  - Оставить только записи с разрешённой лицензией из Global Constraints.
  - Для каждой записать `LicenseShortName`, `Artist` (в виде текста) и адрес страницы файла.
  - Оригиналы скачать в новую пустую `.superpowers/sound-sources/`.
  - Составить манифест, прогнать скрипт через `helper\.venv\Scripts\python.exe -I`.

- [ ] **Step 6: Проверить результат.**
  - В отчёт идёт таблица: папка, файл, длина, RMS dBFS, пик dBFS. Все ≤ 2.0 с, пики ≤ −1 dBFS.
  - `git check-ignore resources/sounds/annoyed/hmph.wav` печатает путь.
  - `git status --short resources/sounds` показывает только `cat-*.wav`, `.gitkeep` и `CREDITS.md`.

- [ ] **Step 7: Написать `CREDITS.md`.**
  - Таблица: File | Folder | Source | Author | License | Changes (trimmed to N s, mono 48 kHz, loudness matched).
  - Абзац о том, что любой файл в папке эмоции становится её звуком.
  - Абзац о том, что `annoyed/hmph.wav` — файл пользователя, он лежит только локально.
  - Абзац о том, что в git попадают только `cat-*`.

- [ ] **Step 8: Обновить заметки.** В `stage-3-4-notes.md` раздел «Голосовой движок (открыт)» становится разделом «Голос → звуки (решено 2026-12-11)». В нём:
  - почему отказались от голоса: Kokoro ровный, без «nya», ударение в «baka»; Chatterbox ~3 ГБ VRAM и ~2–3 с до звука;
  - режим `sounds` по умолчанию, `speech` можно вернуть;
  - клавиша `` ` ``.

- [ ] **Step 9: Run** все четыре проверки, затем **Commit** `feat: cat sounds with credits; user's hmph stays local; notes`.

---

## Уборка (делает контроллер, не задача)

Пользователь одобрил её 2026-12-11. Удалить:
- `.superpowers/tts-trial/` — venv с Chatterbox, ~5.5 ГБ;
- `%USERPROFILE%\.cache\huggingface\hub\models--ResembleAI--chatterbox`;
- `%USERPROFILE%\.cache\huggingface\hub\models--ResembleAI--chatterbox-turbo`.

`voice-samples/` не трогать. До удаления сверить пути, после — сверить освобождённое место.

## Ручная проверка с пользователем (после финального ревью)

1. **Обычное сообщение.**
   - Ответ приходит текстом.
   - Иногда звучит звук эмоции. Рот шевелится на «хмф» и мяу, на мурчании закрыт.
   - Длинный ответ успеваешь дочитать.
2. **Ответ с «nya»** — звучит мяу.
3. **Голос.** `` ` `` (ё) → «listening…» → фраза по-русски → ответ.
4. **Обрыв.**
   - Второе нажатие останавливает запись.
   - Нажатие во время звука обрывает звук.
5. **«Mute sounds»** — тишина. Сняли галочку — звуки вернулись.
6. **«Change hotkey…».**
   - F8 → работает.
   - Перезапуск → F8 сохранилась.
   - Вернуть `` ` ``.
   - Esc и клик мимо окна оставляют старую клавишу.
7. **Лог помощника.**
   - `tts: off`.
   - Меньше RAM и CPU (Kokoro работал на CPU); видеопамяти примерно столько же.
