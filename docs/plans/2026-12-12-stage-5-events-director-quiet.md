# Neko Companion: этап 5 (события, режиссёр, режим тишины). План реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mochi сама замечает, что происходит на компьютере, и иногда коротко комментирует это в облачке, не надоедая. В полноэкранной игре или фильме она прячется и освобождает видеопамять, а по горячей клавише ненадолго показывается, отвечает и снова прячется.

**Architecture:**
- **Наблюдатели в main.**
  - Win32 через `koffi`: активное окно, окна программ, состояние уведомлений Windows.
  - `powerMonitor`: простой. `os`: нагрузка. `fs.watch`: папка «Загрузки».
  - Сырые замеры превращают в события `PcEvent` чистые трекеры. Время в них подставное.
- **Режиссёр** — правила без нейросети. Учитывает паузы, болтливость, режим тишины, «помолчи час», «не беспокоить» Windows, игнор-лист. Пользователь всегда важнее.
- **Реплика на событие.**
  - Модель Ollama загружена — реплику пишет она по короткой заметке о событии.
  - Не загружена — берётся заготовка из `config/event-lines.json`. Модель ради реплики не грузится.
  - Ход идёт по тому же каналу `brain:event`. Первым приходит новое событие `start`.
  - Renderer показывает такой ход, только если пользователь сейчас ничем не занят.
- **Режим тишины** — чистый автомат.
  - Полный экран или игра из списка → спрятать окно, выгрузить модель Ollama (`keep_alive: 0`) и Whisper (новый `/stt/unload` помощника).
  - Горячая клавиша → показаться, ответить, спрятаться.
- **Хвосты планов 1–2:**
  - фоновый опрос помощника (I2);
  - очередь уведомлений (M1+M2);
  - тихая речь и «I didn't hear anything»;
  - таймаут первого ответа;
  - `start()` отменяет старый поток Ollama.

**Tech Stack:**
- Electron 45: `powerMonitor`, `Tray`, `nativeImage`, `Menu`.
- **Новая зависимость `koffi` ^3.5** (npm). Это FFI к `user32` / `kernel32` / `shell32` / `dwmapi`. Готовые бинарники лежат внутри npm-пакета, компилятор не нужен.
- Помощник на FastAPI, тесты vitest и pytest.

**Spec:** `docs/2026-12-11-design.md`, разделы:
- 7.1 — дрёма;
- 7.2 — контекст «что происходит на компе»;
- 7.5 — события и режиссёр;
- 7.7 — режим тишины;
- 9 — приватность;
- 10 — этап 5;
- 11 — тесты.

Изменения после утверждения дизайна:
- **Голоса нет.** `voice.mode: 'silent'`, решено 2026-12-12, вписано в 7.3.
- **Клавиша в режиме тишины** — «показаться и спрятаться». Решение пользователя 2026-12-12, вписано в 7.7.

Хвосты:
- «Заметки для плана 3» в `docs/plans/2026-12-11-stage-1-2-notes.md`;
- «Заметки для планов 3–4» в `docs/plans/2026-12-11-stage-3-4-notes.md`.

**Место:** новая ветка `stage-5` от `main` (4b18f4b), в самом репозитории, без отдельного worktree (как в планах 1–2).

## Global Constraints

- **Окружение.**
  - Корень `C:\Users\dut1v\Documents\claude works\neko-companion`, ветка `stage-5`.
  - Windows 11, PowerShell 5.1: `&&` нет, звать `npm.cmd` / `npx.cmd`.
  - В каждом вызове PowerShell обновлять PATH из Machine+User.
  - Голый `python` — заглушка Microsoft Store. Звать `helper\.venv\Scripts\python.exe`.
- **Файлы.**
  - Файлы с не-ASCII символами писать только инструментами Write/Edit. Никогда через `Set-Content` или замену строк в PowerShell.
  - UTF-8 без BOM. `.ps1` — только ASCII.
- **Коммиты.**
  - Автор — локальная идентичность «Neko Companion Dev» `<neko-dev@localhost>`, она уже настроена.
  - Сообщение заканчивается пустой строкой и `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Почту пользователя никуда не писать.
- **Проверки:** `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:helper`. Все зелёные в конце каждой задачи.
- **Приложение не запускать** (`npm.cmd run dev` — только на ручной проверке с пользователем).
- **Тексты** в облачке, заметках для модели и заготовках — на английском, в тоне Mochi.
- **Безопасность Electron не меняется.**
  - Renderer общается только через `window.neko`.
  - Новые IPC-обработчики в main проверяют отправителя (`e.sender === win.webContents`) и тип данных.
  - Сеть только `127.0.0.1`.
- **Зависимости.**
  - Единственная новая — `koffi` (^3.5.0) в `dependencies`. Других скачиваний нет.
  - electron-vite оставляет её внешней: в `out/main/index.js` стоит `require("koffi")`.
- **Win32 недоступен** (koffi не загрузился или функция упала) — приложение работает дальше без событий окон и полного экрана. В лог одна строка `[events] win32 probe unavailable: …`.
- **Время** во всех трекерах и автоматах — параметр (`now: number` в мс или `Date`), не `Date.now()` внутри. Таймеры — через подменяемый `setTimer(ms, cb) => cancel`.
- **Имена программ** сравниваются без учёта регистра. В заметках и репликах имя без `.exe`: `appLabel('Code.exe') === 'Code'`.
- **Константы.**
  - Окно: смена засчитывается через `FOCUS_DWELL_MS = 90_000`.
  - Программы:
    - «закрыта» — её окон нет 2 опроса подряд (`APP_EXIT_POLLS = 2`);
    - «запущена» — только если её не было видно 10 мин (`APP_REAPPEAR_MS = 600_000`).
  - Присутствие:
    - «отошёл» — простой ≥ `AWAY_MS = 300_000`;
    - «активен» — простой < `ACTIVE_MS = 60_000`;
    - дрёма — простой ≥ 5 мин, а ночью (01:00–04:59) простой ≥ `NIGHT_DOZE_MS = 60_000`;
    - день начинается в 05:00 (`DAY_START_HOUR = 5`).
  - Нагрузка:
    - срабатывает, если CPU ≥ 0.9 или свободной RAM < 0.1 дольше `LOAD_HOLD_MS = 60_000`;
    - снова срабатывает только после спада ниже 0.8 или подъёма выше 0.15.
  - Загрузки:
    - файл готов, если не меняет размер `SETTLE_MS = 3000`;
    - частичные суффиксы `.crdownload .part .partial .tmp .download .opdownload`.
  - Режиссёр:
    - общий промежуток между репликами: quiet 30 мин, normal 10 мин, chatty 3 мин;
    - после хода пользователя `CONVERSATION_GRACE_MS = 60_000`;
    - «помолчи час» — `SNOOZE_MS = 3_600_000`;
    - паузы по типам — в Task 6.
  - Тишина:
    - вход через `QUIET_ENTER_MS = 3000`, выход через `QUIET_EXIT_MS = 30_000`;
    - выгрузка после показа через `PEEK_UNLOAD_MS = 120_000`;
    - показ не дольше `PEEK_MAX_MS = 120_000`;
    - комментарий после тишины, только если она шла ≥ `QUIET_END_MIN_MS = 600_000`.
  - Опросы:
    - быстрый `FAST_POLL_MS = 1500` — окно, полный экран;
    - медленный `SLOW_POLL_MS = 5000` — программы, простой, нагрузка, «не беспокоить»;
    - здоровье помощника `HEALTH_POLL_MS = 10_000`.
  - Модель: первый ответ ждём `FIRST_REPLY_TIMEOUT_MS = 90_000`.
- **Приватность.** Есть программа из `events.ignoreApps` или окно, в заголовке которого есть слово из `events.ignoreTitleWords` (без учёта регистра)? Тогда это окно не попадает:
  - ни в события;
  - ни в заметку для модели;
  - ни в контекст системного промпта.

  Заголовки окон в лог не пишутся никогда.
- **Пользователь важнее.**
  - Реплика на событие не начинается, пока идёт ход пользователя, и в течение 60 с после его хода или нажатия клавиши.
  - Она не показывается, пока открыто поле ввода, идёт запись или видно облачко.
  - Ход пользователя всегда обрывает реплику на событие.
- **Ошибки реплик на события** в облачке не показываются, только в логе.

## Review Focus

Пять ситуаций, которые спека подразумевает, но легко сломать. Под каждую добавлен тест в задачу-владельца.

1. **Она перебивает пользователя.**
   - Реплика на событие во время его хода, в первые 60 с после его хода или клавиши.
   - Или пока он печатает, говорит или читает облачко.
   - Клавиша во время реплики должна побеждать.

   Тесты: `Director` (Task 6), `TurnRunner.startEvent` (Task 7), `ReplyGate.beginMain` (Task 11), `EventLoop.userActive` (Task 13).
2. **Спам.** Вспышки Alt+Tab, программа мигает (свернулась в трей и вернулась), старт с 30 открытыми программами, несколько событий за один опрос. Ожидается:
   - при старте ничего, кроме приветствия;
   - не больше одной реплики на общий промежуток.

   Тесты: `FocusTracker`, `AppTracker` (Task 3), `Director` (Task 6), `EventLoop` (Task 13).
3. **Приватность.** Программа или слово из игнор-листа не попадает ни в реплику, ни в заметку для модели, ни в контекст промпта. Это касается и смены заголовка внутри той же программы (браузер переключился на InPrivate-окно).

   Тесты: `isIgnored` (Task 3), `buildSystemPrompt` (Task 7), `EventLoop` (Task 13).
4. **Режим тишины застревает или мигает.** Не должно ломаться ни в одном из случаев:
   - короткий Alt+Tab из игры (< 30 с) не показывает её;
   - игра из списка держит тишину и без полного экрана;
   - показ без речи прячет её снова;
   - если renderer так и не сказал «я свободен», она прячется через 2 мин;
   - выключение ручного режима, пока игра на весь экран, оставляет тишину;
   - выход из тишины всегда показывает окно.

   Тесты: `QuietMode` (Task 10).
5. **Сломанное окружение.** Всё перечисленное не должно ронять приложение:
   - koffi не загрузился;
   - Ollama лежит;
   - помощник не поднялся за 90 с;
   - нет папки «Загрузки»;
   - битый `event-lines.json` или `settings.json`.

   Ожидается:
   - работает то, что может работать;
   - без модели — заготовки;
   - нет облачков-ошибок от реплик на события.

   Тесты: settings (Task 1), `parseEventLines` и `EventSpeaker` (Task 8), `HealthWatcher` (Task 9), `watchDownloads` (Task 5), `EventLoop` с `probe: null` (Task 13).

## Карта файлов

| Файл | Задача | Что делает |
|---|---|---|
| `src/shared/types.ts`, `src/shared/settings.ts`, `config/settings.json` | 1 | секции `events`, `quiet` |
| `src/main/settings-file.ts` | 1 | безопасная запись одной настройки |
| `src/main/events/win32.ts`, `fullscreen.ts`, `scripts/probe-win32.ts`, `scripts/koffi-electron-check.cjs` | 2 | Win32-замеры, полный экран, «не беспокоить» |
| `src/main/events/types.ts`, `ignore.ts`, `focus-tracker.ts`, `app-tracker.ts` | 3 | `PcEvent`, игнор-лист, смена окна, запуск/закрытие |
| `src/main/events/presence-tracker.ts`, `load-tracker.ts` | 4 | отошёл/вернулся, день, ночь, долгая сессия, дрёма, нагрузка |
| `src/main/events/downloads.ts` | 5 | готовые загрузки |
| `src/main/director/director.ts` | 6 | стоит ли говорить |
| `src/main/brain/conversation.ts`, `turns.ts`, `character.ts` | 7 | ходы-реакции, `start`, таймаут, контекст |
| `src/main/events/event-notes.ts`, `event-lines.ts`, `event-speaker.ts`, `config/event-lines.json`, `src/main/brain/ollama.ts` | 8 | заметка, заготовки, модель загружена/выгрузить |
| `helper/neko_helper/stt.py`, `app.py`, `src/main/voice/helper-client.ts`, `health-watcher.ts` | 9 | выгрузка Whisper, фоновый опрос помощника |
| `src/main/quiet/quiet-mode.ts` | 10 | автомат режима тишины |
| `src/renderer/src/ui/reply-gate.ts`, `notice-queue.ts`, `bubble.ts`, `chat-controller.ts` | 11 | показ ходов main, очередь уведомлений, «я свободен» |
| `src/renderer/src/voice/vad.ts`, `voice-input.ts`, `scene/doze.ts`, `scene/life.ts` | 12 | тихая речь, «ничего не услышала», дрёма |
| `src/main/events/event-loop.ts` | 13 | сборка: замеры → трекеры → режиссёр → реплика, тишина |
| `src/main/index.ts`, `app-menu.ts`, `tray.ts`, `tray-icon.ts`, `overlay/overlay-window.ts`, `brain/brain-ipc.ts` | 14 | проводка, меню, трей |

---

### Task 1: Настройки событий и тишины, безопасная запись настроек

**Files:**
- Modify: `src/shared/types.ts`, `src/shared/settings.ts`, `config/settings.json`, `src/main/voice/hotkey-capture.ts`, `src/main/index.ts`
- Create: `src/main/settings-file.ts`
- Test: `src/shared/settings.test.ts`, `src/main/settings-file.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Chattiness = 'quiet' | 'normal' | 'chatty';
  export interface EventsSettings { enabled: boolean; chattiness: Chattiness; ignoreApps: string[]; ignoreTitleWords: string[]; longSessionHours: number }
  export interface QuietSettings { autoFullscreen: boolean; games: string[] }
  // Settings получает: events: EventsSettings; quiet: QuietSettings
  export function withSetting(raw: string | null, section: string, key: string, value: unknown): string | null; // settings-file.ts
  export function saveSetting(path: string, section: string, key: string, value: unknown): void;            // settings-file.ts
  ```

Значения по умолчанию (дословно):
```ts
events: {
  enabled: true,
  chattiness: 'normal',
  ignoreApps: ['KeePass.exe', 'KeePassXC.exe', '1Password.exe', 'Bitwarden.exe', 'Dashlane.exe', 'LastPass.exe', 'NordPass.exe', 'Enpass.exe', 'RoboForm.exe'],
  ignoreTitleWords: ['InPrivate', 'Incognito', 'Private Browsing', 'Приватный просмотр', 'Инкогнито', 'KeePass', 'Bitwarden', '1Password', 'LastPass'],
  longSessionHours: 2
},
quiet: { autoFullscreen: true, games: [] }
```

- [ ] **Step 1: Тесты настроек** (`src/shared/settings.test.ts`, хелпер `load(json)` уже есть в файле)

```ts
it('events and quiet sections have defaults', () => {
  expect(DEFAULT_SETTINGS.events.chattiness).toBe('normal');
  expect(DEFAULT_SETTINGS.events.ignoreApps).toContain('KeePassXC.exe');
  expect(DEFAULT_SETTINGS.events.ignoreTitleWords).toContain('InPrivate');
  expect(DEFAULT_SETTINGS.quiet).toEqual({ autoFullscreen: true, games: [] });
});
it('partial sections merge with defaults', () => {
  const s = load('{"events":{"chattiness":"chatty"},"quiet":{"games":["eldenring.exe"]}}');
  expect(s.events.chattiness).toBe('chatty');
  expect(s.events.enabled).toBe(true);
  expect(s.quiet).toEqual({ autoFullscreen: true, games: ['eldenring.exe'] });
});
it('bad values fall back with a warning', () => {
  const s = load('{"events":{"chattiness":"loud","ignoreApps":"KeePass.exe","longSessionHours":100},"quiet":{"autoFullscreen":"yes","games":[1,"a.exe"]}}');
  expect(s.events.chattiness).toBe('normal');
  expect(s.events.ignoreApps).toEqual(DEFAULT_SETTINGS.events.ignoreApps);
  expect(s.events.longSessionHours).toBe(2); // допустимо 0.5..12
  expect(s.quiet.autoFullscreen).toBe(true);
  expect(s.quiet.games).toEqual(['a.exe']); // не-строки выбрасываются
  // console.warn вызван
});
it('a section that is not an object is replaced by defaults', () => {
  const s = load('{"voice":"x","events":[],"ollama":null}');
  expect(s.voice.mode).toBe('silent');
  expect(s.events).toEqual(DEFAULT_SETTINGS.events);
  expect(s.ollama.host).toBe('http://127.0.0.1:11434');
  // console.warn вызван
});
```

- [ ] **Step 2: Тесты записи** (`src/main/settings-file.test.ts`, временная папка как в `settings.test.ts`)

```ts
it('creates the section in a missing file', () =>
  expect(JSON.parse(withSetting(null, 'events', 'chattiness', 'quiet')!)).toEqual({ events: { chattiness: 'quiet' } }));
it('keeps everything else and drops a BOM', () => {
  const out = withSetting('\uFEFF{"voice":{"hotkey":"F8"},"userName":"x"}', 'events', 'chattiness', 'chatty')!;
  expect(out.startsWith('{')).toBe(true);
  expect(out.endsWith('\n')).toBe(true);
  expect(JSON.parse(out)).toEqual({ voice: { hotkey: 'F8' }, userName: 'x', events: { chattiness: 'chatty' } });
});
it('refuses files it does not understand', () => {
  expect(withSetting('not json', 'events', 'chattiness', 'quiet')).toBeNull();
  expect(withSetting('[]', 'events', 'chattiness', 'quiet')).toBeNull();
  expect(withSetting('{"events":"x"}', 'events', 'chattiness', 'quiet')).toBeNull();
});
it('saveSetting writes through a temp file', () => {
  // файл {"voice":{"hotkey":"`"}} → saveSetting(path, 'events', 'chattiness', 'quiet')
  // результат содержит обе секции; файла path + '.tmp' нет
});
it('saveSetting throws on a broken file and leaves it untouched', () => {
  // файл 'oops' → expect(() => saveSetting(...)).toThrow(); содержимое по-прежнему 'oops'
});
```

- [ ] **Step 3: Запустить — FAIL**

Run: `npm.cmd test -- src/shared/settings.test.ts src/main/settings-file.test.ts`
Expected: FAIL (нет `events`, нет модуля `settings-file`).

- [ ] **Step 4: Реализовать**
  - `settings.ts`: у каждой секции (`ollama`, `voice`, `events`, `quiet`) — проверка «простой объект, иначе предупреждение и `{}`». Потом проверка полей по правилам из тестов.
  - `settings-file.ts`:
    - `withSetting` — обобщение нынешнего `withHotkey`, с тем же отказом на непонятный файл.
    - `saveSetting`:
      - чтение (нет файла → `null`);
      - `withSetting` вернул `null` → `throw new Error('config/settings.json is not a JSON object, not saved')`;
      - иначе запись в `path + '.tmp'` и `renameSync`.
  - `withHotkey(raw, hotkey)` становится `withSetting(raw, 'voice', 'hotkey', hotkey)`. Его тесты не меняются.
  - В `index.ts` колбэк `save` у `HotkeyCapture` вызывает `saveSetting(settingsPath, 'voice', 'hotkey', acc)`. После успеха — `settings.voice.hotkey = acc`. Поведение M6 (бросок → честное уведомление) сохраняется.
  - `config/settings.json`: добавить секции `events` и `quiet` со значениями по умолчанию.

- [ ] **Step 5: PASS + все 4 проверки, коммит** `feat: events and quiet settings; atomic settings writes`

---

### Task 2: Win32-замеры через koffi

**Files:**
- Modify: `package.json`, `package-lock.json` (`npm.cmd install koffi@^3.5.0`)
- Create: `src/main/events/win32.ts` (склейка без юнит-тестов), `src/main/events/fullscreen.ts`, `scripts/probe-win32.ts`, `scripts/koffi-electron-check.cjs`
- Test: `src/main/events/fullscreen.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // fullscreen.ts
  export interface ForegroundInfo { app: string; title: string; pid: number; className: string; bounds: Rect; monitor: Rect }
  export const SHELL_APPS: readonly string[] = ['explorer.exe', 'lockapp.exe', 'searchhost.exe', 'shellexperiencehost.exe', 'startmenuexperiencehost.exe', 'textinputhost.exe'];
  export const QUNS = { notPresent: 1, busy: 2, d3dFullscreen: 3, presentation: 4, acceptsNotifications: 5, quietTime: 6, app: 7 } as const;
  export function isFullscreenWindow(fg: ForegroundInfo, selfPid: number): boolean;
  export function isFullscreenState(state: number): boolean; // 3 или 4
  export function isDoNotDisturb(state: number): boolean;    // 1 или 6
  // win32.ts
  export interface Win32Probe { foreground(): ForegroundInfo | null; windowApps(): string[]; notificationState(): number }
  export function createWin32Probe(log: (line: string) => void, selfPid?: number): Win32Probe | null; // selfPid по умолчанию process.pid
  ```

Правила `isFullscreenWindow`. Все условия сразу:
- `bounds` **точно** равен `monitor` (x, y, width, height). У развёрнутого окна рамка вылезает на −8 px, поэтому это не полный экран.
- `app` не из `SHELL_APPS` (без учёта регистра).
- `pid !== selfPid`.
- `className` не `Progman` и не `WorkerW`.

Что делает `win32.ts` (API koffi — по `node_modules/koffi/index.d.ts`, `__stdcall`, строки UTF-16 в `Buffer`, обрезать по первому NUL):
- **`foreground()`:**
  - `GetForegroundWindow` → `GetWindowThreadProcessId` → `OpenProcess(0x1000)` + `QueryFullProcessImageNameW` → имя файла.
  - `GetWindowTextW` (≤ 512 символов), `GetClassNameW` (≤ 256), `GetWindowRect`.
  - Монитор: `MonitorFromWindow(hwnd, 2)` + `GetMonitorInfoW` (`cbSize = 40`, берём `rcMonitor`).
  - Нет окна или имени процесса → `null`.
- **`windowApps()`:**
  - `EnumWindows`. Берём окна:
    - видимые (`IsWindowVisible`);
    - без владельца (`GetWindow(hwnd, 4) == 0`);
    - без `WS_EX_TOOLWINDOW` (`0x80` в `GetWindowLongPtrW(hwnd, -20)`);
    - с непустым заголовком;
    - не «спрятанные» (`DwmGetWindowAttribute(hwnd, 14)` → 0);
    - `pid !== selfPid`.
  - Результат — уникальные имена exe (без учёта регистра, первое написание).
- **`notificationState()`:** `SHQueryUserNotificationState`; ошибка → `0`.
- **Ошибки.**
  - Исключение внутри метода ловится. Лог пишется один раз на метод, не на каждый опрос. Метод возвращает `null` / `[]` / `0`.
  - Если не загрузился сам koffi или dll — `[events] win32 probe unavailable: <сообщение>` и `null`.

- [ ] **Step 1: Тесты** (`fullscreen.test.ts`)

```ts
const mon = { x: 0, y: 0, width: 1920, height: 1080 };
const fg = (o: Partial<ForegroundInfo> = {}): ForegroundInfo =>
  ({ app: 'game.exe', title: 'Game', pid: 10, className: 'UnityWndClass', bounds: mon, monitor: mon, ...o });
it('a window exactly covering its monitor is fullscreen', () => expect(isFullscreenWindow(fg(), 1)).toBe(true));
it('a maximized window is not', () => {
  expect(isFullscreenWindow(fg({ bounds: { x: -8, y: -8, width: 1936, height: 1048 } }), 1)).toBe(false);
  expect(isFullscreenWindow(fg({ bounds: { x: -8, y: -8, width: 1936, height: 1096 } }), 1)).toBe(false); // автоскрытие панели задач
});
it('a smaller window is not', () => expect(isFullscreenWindow(fg({ bounds: { x: 0, y: 0, width: 800, height: 600 } }), 1)).toBe(false));
it('shell, desktop and our own window are never fullscreen', () => {
  expect(isFullscreenWindow(fg({ app: 'EXPLORER.EXE' }), 1)).toBe(false);
  expect(isFullscreenWindow(fg({ className: 'WorkerW' }), 1)).toBe(false);
  expect(isFullscreenWindow(fg({ pid: 1 }), 1)).toBe(false);
});
it('notification states', () => {
  expect([3, 4].map(isFullscreenState)).toEqual([true, true]);
  expect([0, 2, 5].map(isFullscreenState)).toEqual([false, false, false]);
  expect([1, 6].map(isDoNotDisturb)).toEqual([true, true]);
  expect([0, 5].map(isDoNotDisturb)).toEqual([false, false]);
});
```

- [ ] **Step 2: FAIL** — `npm.cmd test -- src/main/events/fullscreen.test.ts`
- [ ] **Step 3: Поставить koffi и реализовать** `fullscreen.ts` и `win32.ts`
- [ ] **Step 4: PASS**
- [ ] **Step 5: Живая проверка на этой машине**
  - Run: `npx.cmd tsx scripts/probe-win32.ts`. Скрипт печатает три строки:
    - `foreground: <exe> title=<N chars> fullscreen=<bool>` — заголовок не печатать;
    - `apps: <N> <первые 10 имён>`;
    - `notification state: <n>`.

    Expected: имя терминала или редактора, `fullscreen=false`, `apps` ≥ 1, `state` от 1 до 7.
  - Run: `$env:ELECTRON_RUN_AS_NODE='1'; npx.cmd electron scripts/koffi-electron-check.cjs; Remove-Item Env:ELECTRON_RUN_AS_NODE`. Скрипт делает `require('koffi')`, грузит `user32.dll` и вызывает `GetForegroundWindow`.

    Expected: `koffi ok in electron 45.7.0 true`. Так koffi проверен под ABI Electron.
- [ ] **Step 6: Все 4 проверки, коммит** `feat: win32 probe via koffi (foreground, window apps, notification state)`

---

### Task 3: Событие, игнор-лист, смена окна, запуск и закрытие программ

**Files:**
- Create: `src/main/events/types.ts`, `ignore.ts`, `focus-tracker.ts`, `app-tracker.ts`
- Test: `ignore.test.ts`, `focus-tracker.test.ts`, `app-tracker.test.ts` (в `src/main/events/`)

**Interfaces:**
- Consumes: `SHELL_APPS` из `fullscreen.ts` (Task 2).
- Produces:
  ```ts
  // types.ts
  export type PcEvent =
    | { kind: 'app-focus'; app: string; title: string }
    | { kind: 'app-start'; app: string }
    | { kind: 'app-exit'; app: string }
    | { kind: 'back'; awayMs: number }
    | { kind: 'first-today' }
    | { kind: 'late-night' }
    | { kind: 'long-session'; hours: number }
    | { kind: 'high-load'; what: 'cpu' | 'ram' }
    | { kind: 'download-done'; file: string }
    | { kind: 'quiet-end'; ms: number };
  export type EventKind = PcEvent['kind'];
  export const EVENT_KINDS: readonly EventKind[]; // все 10, в этом порядке
  export function appLabel(app: string): string;   // убирает хвост .exe без учёта регистра
  export const APP_EVENT_EXEMPT: readonly string[]; // [...SHELL_APPS, 'applicationframehost.exe']
  // ignore.ts
  export interface IgnoreRules { apps: readonly string[]; titleWords: readonly string[] }
  export function isIgnored(app: string, title: string, rules: IgnoreRules): boolean;
  // focus-tracker.ts
  export const FOCUS_DWELL_MS = 90_000;
  export interface Activity { app: string; title: string; sinceMs: number }
  export class FocusTracker { update(fg: { app: string; title: string } | null, now: number): PcEvent[]; activity(now: number): Activity | null }
  // app-tracker.ts
  export const APP_EXIT_POLLS = 2;
  export const APP_REAPPEAR_MS = 600_000;
  export class AppTracker { update(apps: readonly string[], now: number): PcEvent[] }
  ```

Правила:
- **`FocusTracker`.**
  - Первое не-`null` окно — точка отсчёта: считается «объявленным», события нет.
  - Новая программа (без учёта регистра) становится кандидатом с момента `now`.
  - Кандидат продержался `FOCUS_DWELL_MS` и отличается от последней объявленной → одно `app-focus` с последним заголовком. После этого он сам становится объявленным.
  - `null` — «следить не за чем»: кандидат сбрасывается, `activity` = `null`.
  - Программы из `APP_EVENT_EXEMPT` ведут себя как `null`.
- **`AppTracker`.**
  - Первый вызов — точка отсчёта.
  - `app-start` — имени не было, теперь есть, и его не видели последние `APP_REAPPEAR_MS`.
  - `app-exit` — имени нет `APP_EXIT_POLLS` опросов подряд.
  - `APP_EVENT_EXEMPT` пропускаются.
  - Дубли в одном замере считаются один раз.
  - В событии последнее увиденное написание имени.

- [ ] **Step 1: Тесты**

```ts
// ignore.test.ts
const rules = { apps: ['keepassxc.exe'], titleWords: ['InPrivate', 'Приватный просмотр', ''] };
it('apps match case-insensitively', () => expect(isIgnored('KeePassXC.exe', 'Vault', rules)).toBe(true));
it('title words match case-insensitively', () => {
  expect(isIgnored('msedge.exe', 'Bank - [inprivate]', rules)).toBe(true);
  expect(isIgnored('firefox.exe', 'Приватный просмотр — Mozilla Firefox', rules)).toBe(true);
});
it('blank words never match everything', () => expect(isIgnored('Code.exe', 'main.ts', rules)).toBe(false));

// focus-tracker.test.ts
const w = (app: string, title = app) => ({ app, title });
it('the first window is the baseline', () => { const t = new FocusTracker(); t.update(w('Code.exe'), 0); expect(t.update(w('Code.exe'), 200_000)).toEqual([]); });
it('staying 90 s in a new app announces it once', () => {
  const t = new FocusTracker(); t.update(w('Code.exe'), 0); t.update(w('chrome.exe', 'Docs'), 1000);
  expect(t.update(w('chrome.exe', 'YouTube'), 91_000)).toEqual([{ kind: 'app-focus', app: 'chrome.exe', title: 'YouTube' }]);
  expect(t.update(w('chrome.exe'), 200_000)).toEqual([]);
});
it('an Alt+Tab flurry says nothing', () => {
  // Code 0 → chrome 1000 → Code 30_000 → chrome 60_000 → Code 89_000 → Code 200_000: каждый вызов возвращает []
});
it('coming back to an older app after another was announced', () => {
  // Code 0, chrome 1000, chrome 91_000 (объявлен), Code 100_000 → [], Code 190_000 → [app-focus Code.exe]
});
it('a null breaks the dwell', () => {
  // Code 0, chrome 1000, null 50_000, chrome 60_000, chrome 140_000 → [], chrome 150_000 → [app-focus chrome.exe]
});
it('app names compare case-insensitively', () => { /* Code.exe 0, code.exe 200_000 → [] */ });
it('shell apps never get announced', () => { /* Code 0, explorer.exe 1000, explorer.exe 200_000 → [] */ });
it('activity reports the current app and time in it', () => {
  const t = new FocusTracker(); t.update(w('chrome.exe', 'YouTube'), 1000);
  expect(t.activity(61_000)).toEqual({ app: 'chrome.exe', title: 'YouTube', sinceMs: 60_000 });
  t.update(null, 62_000); expect(t.activity(62_000)).toBeNull();
});

// app-tracker.test.ts
it('the first sample is the baseline', () => expect(new AppTracker().update(['Code.exe', 'steam.exe'], 0)).toEqual([]));
it('a new app is started', () => { /* затем ['Code.exe','steam.exe','Discord.exe'] на 5000 → [{ kind: 'app-start', app: 'Discord.exe' }] */ });
it('an app gone for two polls is closed', () => { /* steam пропал: 10_000 → [], 15_000 → [{ kind: 'app-exit', app: 'steam.exe' }] */ });
it('one missing poll is not a close', () => { /* Discord пропал на один опрос и вернулся → [] оба раза */ });
it('an app back within 10 minutes is not started again', () => {
  // Discord закрыт (2 опроса), через 5 мин снова есть → []; закрыт снова, через 11 мин есть → [app-start Discord.exe]
});
it('names compare case-insensitively, duplicates count once, shell apps are skipped', () => { /* ... → [] */ });
```

- [ ] **Step 2: FAIL** — `npm.cmd test -- src/main/events`
- [ ] **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: pc events, ignore list, focus and app trackers`

---

### Task 4: Присутствие (день, ночь, отошёл/вернулся, долгая сессия, дрёма) и нагрузка

**Files:**
- Create: `src/main/events/presence-tracker.ts`, `src/main/events/load-tracker.ts`
- Test: `presence-tracker.test.ts`, `load-tracker.test.ts`

**Interfaces:**
- Consumes: `PcEvent` (Task 3).
- Produces:
  ```ts
  // presence-tracker.ts
  export const AWAY_MS = 300_000, ACTIVE_MS = 60_000, NIGHT_DOZE_MS = 60_000, DAY_START_HOUR = 5;
  export function dayKey(now: Date): string;      // 'YYYY-MM-DD' местной даты момента now − 5 ч
  export function isLateNight(now: Date): boolean; // 1 <= час < 5
  export interface PresenceStore { lastDay(): string | null; setLastDay(day: string): void }
  export function createPresenceStore(path: string, log: (line: string) => void): PresenceStore; // JSON { "lastDay": "..." }
  export class PresenceTracker {
    constructor(opts: { longSessionHours: number; store: PresenceStore });
    update(idleMs: number, now: Date): PcEvent[];
    get dozing(): boolean;
    get away(): boolean;
  }
  // load-tracker.ts
  export const LOAD_HOLD_MS = 60_000, CPU_HIGH = 0.9, CPU_REARM = 0.8, RAM_FREE_LOW = 0.1, RAM_FREE_REARM = 0.15;
  export interface CpuTimes { user: number; nice: number; sys: number; idle: number; irq: number }
  export function cpuBusy(prev: readonly CpuTimes[], next: readonly CpuTimes[]): number; // 1 − Σidleδ/Σtotalδ; 0 если Σtotalδ = 0
  export class LoadTracker { update(s: { cpu: number; freeRam: number }, now: number): PcEvent[] }
  ```

Правила `PresenceTracker` («активен» = `idleMs < ACTIVE_MS`):
- **`first-today`.** Активен и `dayKey(now) !== store.lastDay()` → событие и `setLastDay`.
- **`back`.**
  - При `idleMs ≥ AWAY_MS` — `away = true`, начало = `now − idleMs`.
  - Когда снова активен — `{ back, awayMs: now − начало }`, `away = false`. Сессия начинается заново.
- **`long-session`.** Активен и с начала сессии прошло ≥ `longSessionHours` ч → `{ long-session, hours }`. Отсчёт начинается заново с `now`. Начало сессии — первый `update` или `back`.
- **`late-night`.** Активен и `isLateNight(now)` → одно событие на `dayKey` (в памяти).
- **`dozing`** = `idleMs ≥ AWAY_MS || (isLateNight(now) && idleMs ≥ NIGHT_DOZE_MS)`.
- **`createPresenceStore`.** Нет файла или мусор → `lastDay() === null`. Ошибка записи → лог, без броска.

Правила `LoadTracker`:
- **CPU.**
  - `cpu ≥ CPU_HIGH` непрерывно `LOAD_HOLD_MS` → одно `{ high-load, what: 'cpu' }`.
  - Любое значение ниже 0.9 сбрасывает отсчёт.
  - Повтор возможен только после значения < `CPU_REARM`.
- **RAM** — так же: `freeRam < RAM_FREE_LOW`, повтор после `> RAM_FREE_REARM`.

- [ ] **Step 1: Тесты** (даты местные: `const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m)`)

```ts
it('dayKey starts the day at 05:00', () => {
  expect(dayKey(at(12, 4, 59))).toBe('2026-12-11');
  expect(dayKey(at(12, 5, 0))).toBe('2026-12-12');
});
it('late night is 01:00–04:59', () => expect([at(12, 0, 59), at(12, 1), at(12, 4, 59), at(12, 5)].map(isLateNight)).toEqual([false, true, true, false]));
it('first-today once per day, only when active', () => {
  // store lastDay null: update(120_000, 10:00) → []; update(1000, 10:01) → [{kind:'first-today'}], store '2026-12-12'; update(0, 11:00) → []
  // новый трекер со store '2026-12-12': update(0, 12:00) → []
});
it('back after 5+ minutes away', () => {
  // update(0, 10:00); update(300_000, 10:05) → [], away true; update(2000, 10:20) → [{ kind: 'back', awayMs: 1_200_000 }], away false
});
it('a short break is not "back"', () => { /* idle 200_000, затем 1000 → [] */ });
it('dozing', () => {
  // 14:00: idle 299_000 → false; 300_000 → true; 02:00: idle 59_000 → false, 60_000 → true; затем idle 0 → false
});
it('long session every N hours', () => {
  // hours 2: update(0, 10:00); (0, 11:59) → []; (0, 12:00) → [{ kind: 'long-session', hours: 2 }]; (0, 13:00) → []
});
it('late night once per night, only when active', () => {
  // store '2026-12-11'; 12 дек 01:30 idle 120_000 → []; 01:31 idle 0 → [{ kind: 'late-night' }]; 02:30 → []
  // 13 дек 01:10 → содержит { kind: 'late-night' } (рядом может быть first-today: ночь уже относится к новому дню '2026-12-12')
});
it('the store survives a restart and ignores garbage', () => { /* tmp-папка: missing → null; setLastDay; новый store читает; мусор в файле → null */ });

it('cpuBusy from os.cpus() deltas', () => {
  const t = (user: number, idle: number) => ({ user, nice: 0, sys: 0, idle, irq: 0 });
  expect(cpuBusy([t(100, 100)], [t(190, 110)])).toBeCloseTo(0.9);
  expect(cpuBusy([t(1, 1)], [t(1, 1)])).toBe(0);
  expect(cpuBusy([t(0, 0), t(0, 0)], [t(100, 0), t(0, 100)])).toBeCloseTo(0.5);
});
it('high cpu for a minute fires once', () => {
  // cpu 0.95 каждые 5 с: до 55_000 → [], на 60_000 → [{ kind: 'high-load', what: 'cpu' }], дальше до 300_000 → []
});
it('a dip resets the hold; re-arm needs < 0.8', () => {
  // 0.95 0..30_000, 0.85 на 35_000, 0.95 с 40_000 → событие на 100_000; потом 0.85 и снова 0.95 минуту → []; потом 0.7 и 0.95 минуту → событие
});
it('low free ram for a minute fires once', () => { /* freeRam 0.05 → {what:'ram'} на 60_000; повтор после > 0.15 */ });
```

- [ ] **Step 2: FAIL** — `npm.cmd test -- src/main/events`
- [ ] **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: presence (day, night, away/back, long session, doze) and load trackers`

---

### Task 5: Готовые загрузки

**Files:**
- Create: `src/main/events/downloads.ts`
- Test: `src/main/events/downloads.test.ts`

**Interfaces:**
- Consumes: ничего.
- Produces:
  ```ts
  export const PARTIAL_SUFFIXES = ['.crdownload', '.part', '.partial', '.tmp', '.download', '.opdownload'] as const;
  export const SETTLE_MS = 3000, RECENT_MS = 120_000, ANNOUNCED_TTL_MS = 600_000;
  export function isPartialDownload(name: string): boolean; // суффикс из списка (без учёта регистра), или имя начинается с '~$' или '.'
  export interface FileStat { size: number; mtimeMs: number; isFile: boolean }
  export interface DownloadDeps {
    stat(name: string): FileStat | null; exists(name: string): boolean;
    setTimer(ms: number, cb: () => void): () => void; now(): number; onDone(name: string): void;
  }
  export class DownloadWatcher { constructor(deps: DownloadDeps); changed(name: string): void; dispose(): void }
  export function watchDownloads(dir: string, onDone: (file: string) => void, log: (line: string) => void): { close(): void };
  ```

Правила `DownloadWatcher`:
- `changed(name)`: частичное имя пропускается. Иначе таймер `SETTLE_MS` для этого имени заводится заново.
- **Срабатывание таймера:**
  - нет файла, не файл или размер 0 → стоп;
  - размер отличается от запомненного (или запомненного нет) → запомнить и завести таймер ещё раз;
  - размер тот же → объявить `onDone(name)` один раз, если выполнены все условия:
    - нет соседа `name + суффикс` ни для одного частичного суффикса;
    - `mtimeMs ≥ now − RECENT_MS`;
    - это имя не объявлялось последние `ANNOUNCED_TTL_MS`.
- **`watchDownloads`.**
  - Склейка: `fs.watch(dir)` → `changed(filename)`.
  - Нет папки или `fs.watch` бросил → лог `[events] downloads folder not watched: <msg>` и `{ close() {} }`.

- [ ] **Step 1: Тесты** (фейковая ФС — `Map<string, FileStat>`, фейковые таймеры с ручным продвижением времени)

```ts
it('partial names', () => {
  expect(['x.CRDOWNLOAD', 'y.part', '~$doc.docx', '.hidden'].map(isPartialDownload)).toEqual([true, true, true, true]);
  expect(['x.zip', 'notes.tmp.txt'].map(isPartialDownload)).toEqual([false, false]);
});
it('chrome: .crdownload renamed to the final name is announced once', () => {
  // changed('a.zip.crdownload') ×3 → таймеров нет; появляется 'a.zip' (size 100, mtime now) → changed('a.zip')
  // через 3000 → ничего (размер запомнен), через 6000 → onDone('a.zip') один раз
});
it('a still-growing file waits', () => { /* размер 100 → 200 → 200: onDone только после двух одинаковых замеров */ });
it('firefox: the empty placeholder next to .part is not announced', () => {
  // 'b.pdf' size 0 и 'b.pdf.part' → changed('b.pdf') → ничего; потом .part удалён, b.pdf size 500, changed → onDone('b.pdf')
});
it('old files and repeats are skipped', () => {
  // mtime 10 мин назад → ничего; один и тот же файл дважды в течение 10 мин → один onDone
});
it('dispose cancels pending checks', () => { /* changed, dispose, время вперёд → onDone не вызван */ });
it('a missing folder is logged, not thrown', () => {
  // const log = vi.fn(); const h = watchDownloads(join(tmp, 'nope'), vi.fn(), log)
  // expect(log).toHaveBeenCalledWith(expect.stringContaining('downloads folder not watched')); h.close()
});
```

- [ ] **Step 2: FAIL** — `npm.cmd test -- src/main/events/downloads.test.ts`
- [ ] **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: finished downloads watcher`

---

### Task 6: Режиссёр

**Files:**
- Create: `src/main/director/director.ts`
- Test: `src/main/director/director.test.ts`

**Interfaces:**
- Consumes: `PcEvent`, `EventKind` (Task 3), `Chattiness` (Task 1).
- Produces:
  ```ts
  export const GLOBAL_GAP_MS: Record<Chattiness, number> = { quiet: 1_800_000, normal: 600_000, chatty: 180_000 };
  export const KIND_COOLDOWN_MS: Record<EventKind, number> = {
    'app-focus': 1_200_000, 'app-start': 900_000, 'app-exit': 900_000, back: 1_800_000, 'first-today': 0,
    'late-night': 21_600_000, 'long-session': 3_600_000, 'high-load': 1_800_000, 'download-done': 300_000, 'quiet-end': 600_000
  };
  export const SAME_APP_COOLDOWN_MS = 3_600_000;   // тот же kind про ту же программу
  export const CONVERSATION_GRACE_MS = 60_000;
  export const SNOOZE_MS = 3_600_000;
  export const QUIET_CHATTINESS_KINDS: readonly EventKind[] = ['first-today', 'back', 'late-night', 'long-session', 'download-done', 'quiet-end'];
  export const GAP_EXEMPT: readonly EventKind[] = ['first-today'];
  export interface DirectorState {
    enabled: boolean; chattiness: Chattiness; quiet: boolean; snoozedUntil: number;
    doNotDisturb: boolean; busy: boolean; lastUserAt: number;
  }
  export type Verdict = 'speak' | 'disabled' | 'quiet' | 'snoozed' | 'dnd' | 'busy' | 'conversation' | 'chattiness' | 'cooldown' | 'gap';
  export class Director { consider(e: PcEvent, now: number, s: DirectorState): Verdict }
  ```

Проверки идут строго в таком порядке, первая сработавшая — ответ:
1. `!enabled`
2. `quiet`
3. `snoozedUntil > now`
4. `doNotDisturb`
5. `busy`
6. `now − lastUserAt < CONVERSATION_GRACE_MS` → `'conversation'`
7. `chattiness === 'quiet'` и тип не из `QUIET_CHATTINESS_KINDS` → `'chattiness'`
8. пауза типа или пауза «тот же тип + та же программа» → `'cooldown'`
9. общий промежуток (кроме `GAP_EXEMPT`) → `'gap'`

`'speak'` записывает время для всех трёх пауз. Остальные ответы ничего не записывают.

- [ ] **Step 1: Тесты**

```ts
const base: DirectorState = { enabled: true, chattiness: 'normal', quiet: false, snoozedUntil: 0, doNotDisturb: false, busy: false, lastUserAt: -Infinity };
const start = (app = 'steam.exe'): PcEvent => ({ kind: 'app-start', app });
const min = 60_000;
it('speaks the first event', () => expect(new Director().consider(start(), 0, base)).toBe('speak'));
it('keeps the global gap for the chattiness', () => {
  // normal: speak на 0; download-done на 9 мин → 'gap'; на 10 мин → 'speak'
  // chatty: второй на 3 мин → 'speak'; quiet: back на 29 мин → 'gap', на 30 → 'speak'
});
it('keeps the per-kind cooldown', () => { /* app-start A на 0; app-start B на 11 мин → 'cooldown'; на 15 мин → 'speak' */ });
it('keeps the same-app cooldown per kind', () => {
  // app-start steam 0; app-exit steam 20 мин → 'speak'; app-start steam 40 мин → 'cooldown'; 61 мин → 'speak'
});
it('blocks in order', () => {
  const d = new Director();
  expect(d.consider(start(), 0, { ...base, enabled: false })).toBe('disabled');
  expect(d.consider(start(), 0, { ...base, quiet: true, snoozedUntil: 10 })).toBe('quiet');
  expect(d.consider(start(), 0, { ...base, snoozedUntil: 10 })).toBe('snoozed');
  expect(d.consider(start(), 0, { ...base, doNotDisturb: true })).toBe('dnd');
  expect(d.consider(start(), 0, { ...base, busy: true })).toBe('busy');
  expect(d.consider(start(), 100_000, { ...base, lastUserAt: 70_000 })).toBe('conversation');
  expect(d.consider(start(), 100_000, { ...base, lastUserAt: 39_000 })).toBe('speak');
});
it('quiet chattiness keeps only the important kinds', () => {
  // quiet: app-start → 'chattiness', high-load → 'chattiness', back → 'speak'
});
it('first-today ignores the global gap', () => { /* download-done на 0; first-today на 1 мин → 'speak' */ });
it('a blocked event does not use up a cooldown', () => { /* 'busy' на 0, тот же event на 1000 без busy → 'speak' */ });
```

- [ ] **Step 2: FAIL** — `npm.cmd test -- src/main/director`
- [ ] **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: rule-based director`

---

### Task 7: Мозг: ходы-реакции, событие `start`, таймаут, контекст в промпте

**Files:**
- Modify: `src/shared/types.ts`, `src/shared/notices.ts`, `src/main/brain/conversation.ts`, `turns.ts`, `character.ts`
- Test: `conversation.test.ts`, `turns.test.ts`, `character.test.ts`

**Interfaces:**
- Consumes: `Activity`, `appLabel` (Task 3).
- Produces:
  ```ts
  // types.ts
  export type TurnStartEvent = { type: 'start' };
  export type ReplyEvent = (ConversationEvent | SpeechEvent | TurnStartEvent) & { requestId: number };
  export interface CannedLine { emotion: Emotion; text: string }
  // notices.ts
  export const SLOW_BRAIN = "My head is stuck... Is Ollama okay?";
  // conversation.ts
  export function eventMessage(note: string): string;
  //   `[Something happened on the PC; the user did not say this] ${note} React in character in one short sentence.`
  Conversation.react(note: string): AsyncGenerator<ConversationEvent>; // как send(), но сообщение user = eventMessage(note)
  Conversation.remember(note: string, line: CannedLine): void;       // добавляет пару user eventMessage(note) / assistant `[emotion] text`
  // turns.ts
  export const FIRST_REPLY_TIMEOUT_MS = 90_000;
  export type EventTurnInput = { note: string; line?: CannedLine };
  TurnRunner.startEvent(input: EventTurnInput): number; // 0, если ход уже идёт
  TurnRunner.busy: boolean;                              // от start/startEvent до конца run
  TurnRunner.lastUserTurnAt: number;                     // время последнего start(); −Infinity до первого
  // TurnRunnerDeps.conversation получает react(note) и remember(note, line);
  // новые необязательные deps: now?(): number; setTimer?(ms, cb): () => void
  // character.ts
  buildSystemPrompt(sheet, ctx: { userName: string; now: Date; activity?: Activity | null }): string;
  ```

Правила:
- **`start(input)`** вызывает `deps.conversation.cancel()`, прежде чем начать новый ход. Это закрывает пункт «Чинить»: голосовой ход больше не оставляет старый поток Ollama дописывать реплику, которую пользователь не видел.
- **`startEvent`.**
  - Если `busy`, возвращает 0 и ничего не шлёт.
  - Иначе первым событием хода шлёт `{ type: 'start' }`.
  - С `line`:
    - `conversation.remember(note, line)`;
    - события `emotion` → `text` (весь текст) → `done`;
    - текст уходит в звуковой конвейер как обычно, в конце `speech-end`.
  - Без `line`: `conversation.react(note)` и обычный поток событий.
- **Ошибка хода-реакции** (событие `error` или исключение):
  - лог `[turn] event line failed: <msg>`;
  - вместо `error` уходит `{ type: 'done', text: '' }`;
  - потом `speech-end`.
- **Таймаут первого ответа.** От начала `send` / `react` до первого события беседы прошло `FIRST_REPLY_TIMEOUT_MS`:
  - `conversation.cancel()`;
  - ход пользователя получает `error` с текстом `SLOW_BRAIN`;
  - ход-реакция — путь ошибки выше.

  Таймер ставится через `deps.setTimer` (по умолчанию `setTimeout`) и снимается на первом событии.
- **Системный промпт.**
  - Строка `Your words are spoken aloud: no emoji, no markdown, no lists.` заменяется на `Your words appear in a small speech bubble: no emoji, no markdown, no lists.`.
  - Если `activity` есть, после строки времени добавляется ``The user is in ${appLabel(app)}${title ? ` ("${title}")` : ''} for ${Math.floor(sinceMs / 60000)} min.``.
  - `title` длиннее 60 символов обрезается до 60 плюс `…`.

- [ ] **Step 1: Тесты**

```ts
// conversation.test.ts (фейковый chat как в файле)
it('react sends the event as a marked user message and keeps it in history', async () => {
  // react('The user just opened steam.') → chat получил последним { role: 'user', content: eventMessage('The user just opened steam.') }
  // после done: history = [user eventMessage(...), assistant '[annoyed] Steam again?']
});
it('a failed react removes its event message', async () => { /* chat бросает → error, history пустая */ });
it('remember stores a canned line without calling the model', () => {
  // remember('note', { emotion: 'annoyed', text: 'Hmph.' }) → history = [user eventMessage('note'), assistant '[annoyed] Hmph.']; chat не вызван
});

// turns.test.ts (фейковая беседа из файла + react/remember)
it('an event turn starts with a start event', async () => {
  // startEvent({ note: 'n' }) → события: start, emotion, text, done, speech-end(0) с одним requestId
});
it('a canned event line skips the model', async () => {
  // startEvent({ note: 'n', line: { emotion: 'happy', text: 'Hi.' } }) → start, emotion happy, text 'Hi.', done 'Hi.', speech-end; remember('n', line)
});
it('an event turn never interrupts a running turn', () => { /* идёт start({text}) → startEvent(...) === 0, событий нет */ });
it('a user turn aborts an event turn and cancels the conversation first', async () => {
  // startEvent висит; start({ text: 'hi' }) → conversation.cancel() вызван ДО send('hi'); событий старого хода больше нет
});
it('a voice turn cancels the previous stream before speech recognition', async () => {
  // start({text:'a'}) висит в потоке; start({audio}) → cancel() вызван до stt(); ответ 'a' не попал в историю фейка
});
it('busy and lastUserTurnAt', async () => {
  // deps.now = () => 1234: после start → lastUserTurnAt 1234, busy true; после speech-end busy false; startEvent не меняет lastUserTurnAt
});
it('an event turn error is logged, not shown', async () => {
  // react выдаёт { type: 'error' } → нет события error; есть done '' и speech-end; лог '[turn] event line failed: ...'
});
it('a silent model times out', async () => {
  // фейковый setTimer; send не выдаёт ничего → по таймеру 90_000: cancel() и error SLOW_BRAIN
  // если первое событие пришло раньше — таймер снят, ошибки нет
});

// character.test.ts
it('adds what the user is doing', () => {
  const p = buildSystemPrompt(sheet, { userName: '', now, activity: { app: 'chrome.exe', title: 'YouTube - cats', sinceMs: 25 * 60_000 } });
  expect(p).toContain('The user is in chrome ("YouTube - cats") for 25 min.');
});
it('no activity, no line; long titles are cut', () => { /* без activity нет 'The user is in'; title 100 символов → 60 + '…' */ });
it('talks about the bubble, not about speaking aloud', () => {
  expect(p).toContain('Your words appear in a small speech bubble');
  expect(p).not.toContain('spoken aloud');
});
```

- [ ] **Step 2: FAIL** — `npm.cmd test -- src/main/brain`
- [ ] **Step 3: Реализовать.** `send` и `react` делят один приватный метод, отличается только текст сообщения пользователя.
- [ ] **Step 4: PASS + 4 проверки** (renderer пока игнорирует `start`: его никто не вызывает до Task 14). Коммит `feat: event turns (start event, canned lines), first-reply timeout, activity in prompt`

---

### Task 8: Голос событий: заметка для модели, заготовки, загружена ли модель

**Files:**
- Create: `src/main/events/event-notes.ts`, `event-lines.ts`, `event-speaker.ts`, `config/event-lines.json`
- Modify: `src/main/brain/ollama.ts`
- Test: `event-notes.test.ts`, `event-lines.test.ts`, `event-speaker.test.ts`, `src/main/brain/ollama.test.ts`

**Interfaces:**
- Consumes: `PcEvent`, `appLabel` (Task 3); `CannedLine`, `EventTurnInput`, `TurnRunner.startEvent` (Task 7).
- Produces:
  ```ts
  export function eventNote(e: PcEvent): string;
  export type EventLines = Partial<Record<EventKind, CannedLine[]>>;
  export function parseEventLines(json: string, log: (line: string) => void): EventLines;
  export function loadEventLines(path: string, log: (line: string) => void): EventLines; // нет файла / мусор → {} и одна строка лога
  export function fillLine(line: CannedLine, e: PcEvent): CannedLine | null;
  export class LinePicker { constructor(lines: EventLines, random?: () => number); pick(e: PcEvent): CannedLine | null }
  export class EventSpeaker {
    constructor(deps: { runner: { startEvent(i: EventTurnInput): number }; modelLoaded(): Promise<boolean>; picker: LinePicker; log(line: string): void });
    speak(e: PcEvent): Promise<boolean>; // true, если ход начат
  }
  // ollama.ts
  export async function isModelLoaded(cfg: OllamaSettings, client?: { ps(): Promise<{ models: { name: string; model: string }[] }> }): Promise<boolean>;
  export async function unloadModel(cfg: OllamaSettings, client?: { generate(req: { model: string; prompt: string; keep_alive?: string | number }): Promise<unknown> }): Promise<boolean>;
  ```

`eventNote` — дословно (`label = appLabel(app)`; `min(ms) = Math.round(ms / 60000)`):

| kind | заметка |
|---|---|
| app-focus | `The user switched to ${label} ("${title}") and has stayed there for a while.` (без скобок, если `title` пуст) |
| app-start | `The user just opened ${label}.` |
| app-exit | `The user just closed ${label}.` |
| back | `The user came back to the computer after ${min(awayMs)} minutes away.` |
| first-today | `The user just sat down at the computer for the first time today. Greet them.` |
| late-night | `It is late at night and the user is still at the computer.` |
| long-session | `The user has been at the computer for ${hours} hours without a break.` |
| high-load | cpu: `The computer's processor has been at full load for over a minute.`; ram: `The computer is almost out of memory.` |
| download-done | `A download just finished: "${file}".` |
| quiet-end | `The user just finished a fullscreen game or video after ${min(ms)} minutes.` |

Заготовки:
- Формат строки — `[эмоция] текст`. Нет тега или тег неизвестный → `neutral`, вся строка — текст.
- Подстановки:
  - `{app}` = `appLabel(app)`;
  - `{minutes}` — для `back` из `awayMs`, для `quiet-end` из `ms`, округлённо;
  - `{hours}`;
  - `{file}` — не длиннее 40 символов, дальше `…`.
- В строке есть подстановка, а у события нет значения → `fillLine` возвращает `null`, и строка не используется.
- `LinePicker` берёт случайную строку. Тот же текст два раза подряд для одного kind не выдаёт, если строк ≥ 2: при совпадении берёт следующую по кругу.

`EventSpeaker.speak(e)`:
- `note = eventNote(e)`.
- `modelLoaded()` (бросок → `false`) истинно → `startEvent({ note })`.
- Иначе `line = picker.pick(e)`:
  - нет строки → лог `[events] no canned line for <kind>`, `false`;
  - есть → `startEvent({ note, line })`.
- `startEvent` вернул 0 → `false`.

`config/event-lines.json` — дословно:
```json
{
  "app-focus": ["[neutral] Back to {app}? Don't break anything, dummy.", "[annoyed] {app} again? Hmph. Fine, I'll watch."],
  "app-start": ["[annoyed] {app} again? ...Fine. Whatever.", "[surprised] Oh, {app}? Don't let me distract you. Not that I would."],
  "app-exit": ["[neutral] Done with {app}? Finally.", "[happy] Bye, {app}. I won't miss it."],
  "back": ["[annoyed] Where were you?! N-not that I was waiting.", "[sleepy] Oh, you're back... I was just resting my eyes, nya."],
  "first-today": ["[happy] Hmph, you're finally here. Good morning, I guess.", "[neutral] Oh, it's you. ...Hi. Don't make it weird."],
  "late-night": ["[annoyed] It's way past one, you idiot. Go to sleep.", "[sleepy] It's so late... Bed. Now. Nya."],
  "long-session": ["[annoyed] {hours} hours straight, dummy. Stand up and stretch.", "[neutral] You've been sitting for {hours} hours. Drink some water. N-not for me."],
  "high-load": ["[surprised] Your PC is wheezing. What are you doing to it?", "[annoyed] Everything is so slow. Close something, baka."],
  "download-done": ["[neutral] Your download finished: {file}. You're welcome.", "[happy] {file} is done downloading. Hmph, I kept an eye on it."],
  "quiet-end": ["[annoyed] {minutes} minutes of that? Finally you remember I exist.", "[neutral] Done already? I was napping anyway."]
}
```

- [ ] **Step 1: Тесты**

```ts
it('notes for every kind', () => {
  expect(eventNote({ kind: 'app-start', app: 'steam.exe' })).toBe('The user just opened steam.');
  expect(eventNote({ kind: 'app-focus', app: 'Code.exe', title: '' })).toBe('The user switched to Code and has stayed there for a while.');
  expect(eventNote({ kind: 'back', awayMs: 1_230_000 })).toBe('The user came back to the computer after 21 minutes away.');
  // …и по одной проверке на каждый оставшийся kind, строки из таблицы
});
it('parses lines with emotion tags', () => {
  const lines = parseEventLines('{"back":["[sleepy] Oh. Hi.","No tag here","[angry] Odd tag", 5],"bogus":["x"]}', log);
  expect(lines.back).toEqual([{ emotion: 'sleepy', text: 'Oh. Hi.' }, { emotion: 'neutral', text: 'No tag here' }, { emotion: 'neutral', text: '[angry] Odd tag' }]);
  expect(lines).not.toHaveProperty('bogus'); // + лог про неизвестный kind
});
it('broken json gives no lines', () => expect(parseEventLines('{oops', log)).toEqual({}));
it('the shipped file parses and covers every kind', () => {
  const lines = loadEventLines(join(process.cwd(), 'config', 'event-lines.json'), log);
  for (const k of EVENT_KINDS) expect(lines[k]?.length).toBeGreaterThanOrEqual(2);
});
it('fills placeholders and refuses missing ones', () => {
  expect(fillLine({ emotion: 'neutral', text: '{app} again?' }, { kind: 'app-start', app: 'steam.exe' })).toEqual({ emotion: 'neutral', text: 'steam again?' });
  expect(fillLine({ emotion: 'neutral', text: '{app}?' }, { kind: 'back', awayMs: 1 })).toBeNull();
  // {file} длиной 50 → 40 символов + '…'
});
it('the picker does not repeat itself', () => { /* random = () => 0, две строки → первая, вторая, первая */ });
it('speaks with the model when it is loaded', async () => { /* modelLoaded true → startEvent({ note }) без line */ });
it('uses a canned line when the model is not loaded or the check fails', async () => { /* false и throw → startEvent({ note, line }) */ });
it('no line, no turn', async () => { /* kind без строк → false и лог */ });

// ollama.test.ts
it('isModelLoaded asks ollama ps', async () => {
  // ps → { models: [{ name: 'ornith-1.5:9b', model: 'ornith-1.5:9b' }] } → true; другая модель → false; ps бросает → false
});
it('unloadModel sends keep_alive 0', async () => {
  // generate вызван с { model, prompt: '', keep_alive: 0 } → true; бросок → false; пустая модель → false, generate не вызван
});
```

- [ ] **Step 2: FAIL** — `npm.cmd test -- src/main/events src/main/brain/ollama.test.ts`
- [ ] **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: event notes, canned lines and model state`

---

### Task 9: Помощник выгружает Whisper; main следит за помощником в фоне (I2)

**Files:**
- Modify: `helper/neko_helper/stt.py`, `helper/neko_helper/app.py`, `src/shared/types.ts`, `src/shared/notices.ts`, `src/main/voice/helper-client.ts`
- Create: `src/main/voice/health-watcher.ts`
- Test: `helper/tests/test_app.py`, `helper/tests/test_stt.py`, `src/main/voice/helper-client.test.ts`, `src/main/voice/health-watcher.test.ts`

**Interfaces:**
- Produces:
  - **Python.** У `WhisperStt` появляются:
    - свойство `loaded: bool`;
    - `unload() -> None` — модель `None`, `gc.collect()`;
    - `load() -> None` — повторно вызывает `load_whisper` с исходными аргументами;
    - `transcribe` сам загружает модель, если она выгружена.

    Всё под `_lock`. В протоколе `SttEngine` те же три члена.
  - **HTTP.**
    - `POST /stt/unload` → `{"loaded": false}`;
    - `POST /stt/load` → `{"loaded": true}`; исключение → 500 `{"error": ...}`;
    - без stt → 503;
    - запрос с `Origin` → 403 (уже есть).
    - `/health.stt` получает `"loaded": bool`.
  - **TS:**
  ```ts
  // types.ts: HelperHealth.stt += loaded?: boolean
  // helper-client.ts
  sttUnload(): Promise<boolean>; // POST /stt/unload, таймаут 10 с, false при любой ошибке
  sttLoad(): Promise<boolean>;   // POST /stt/load, таймаут 60 с
  // health-watcher.ts
  export const HEALTH_POLL_MS = 10_000;
  export function healthKey(h: HelperHealth | null): string; // 'down' | `up:${stt.ready}:${tts.ready}` (loaded не входит)
  export class HealthWatcher {
    constructor(deps: { ping(): Promise<HelperHealth | null>; onChange(h: HelperHealth | null): void; setTimer(ms: number, cb: () => void): () => void; log(line: string): void });
    start(initial: HelperHealth | null): void; // запоминает ключ initial и опрашивает каждые HEALTH_POLL_MS
    stop(): void;
  }
  // notices.ts
  export function noticeEarsReady(hotkey: string | null): Notice;
  // { emotion: 'happy', text: hotkey ? `My ears work now. Press ${hotkey} and talk.` : 'My ears work now.' }
  ```
- Правила `HealthWatcher`:
  - `onChange` вызывается только при смене `healthKey`;
  - бросок `ping` = `null`;
  - следующий опрос заводится после завершения предыдущего (без наложений);
  - после `stop()` опросов нет.

- [ ] **Step 1: Тесты**

```python
# test_app.py (фейковый движок с loaded/load/unload)
def test_stt_unload_and_load(client_with_fake_stt):
    assert client.post('/stt/unload').json() == {'loaded': False}
    assert client.get('/health').json()['stt']['loaded'] is False
    assert client.post('/stt/load').json() == {'loaded': True}
def test_unload_without_stt_is_503(): ...
def test_unload_from_a_browser_is_403(): ...  # заголовок Origin
# test_stt.py (фабрика-счётчик, как в файле)
def test_transcribe_reloads_after_unload(): ...  # unload → transcribe → фабрика вызвана второй раз, loaded True
def test_load_twice_builds_once(): ...
def test_unload_drops_the_model(): ...           # после unload loaded False
```
```ts
// helper-client.test.ts
it('sttUnload posts without an Origin header', async () => { /* fetch получил POST /stt/unload, в headers нет origin → true */ });
it('sttLoad is false on 503 or a network error', async () => { /* ... */ });
// health-watcher.test.ts (фейковые таймеры)
it('reports a helper that came up late', async () => { /* start(null); ping → health → onChange(health) один раз */ });
it('ignores polls that change nothing, including loaded', async () => { /* тот же health с loaded false → onChange не вызван */ });
it('reports a helper that died', async () => { /* up → ping null → onChange(null) */ });
it('a throwing ping counts as down', async () => { /* ... */ });
it('stop ends polling', () => { /* stop → таймер не заведён снова, ping не вызывается */ });
```

- [ ] **Step 2: FAIL** — `npm.cmd test -- src/main/voice` и `npm.cmd run test:helper`
- [ ] **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: helper can unload whisper; background helper health watch`

---

### Task 10: Автомат режима тишины

**Files:**
- Create: `src/main/quiet/quiet-mode.ts`
- Test: `src/main/quiet/quiet-mode.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const QUIET_ENTER_MS = 3000, QUIET_EXIT_MS = 30_000, PEEK_UNLOAD_MS = 120_000, PEEK_MAX_MS = 120_000;
  export interface QuietModeDeps {
    hide(): void; show(peek: boolean): void; interrupt(): void;
    unloadModels(): void; loadModels(): void; wake(): void; ended(ms: number): void; log(line: string): void;
  }
  export type QuietReason = 'off' | 'auto' | 'manual';
  export class QuietMode {
    constructor(deps: QuietModeDeps, opts: { autoFullscreen: boolean });
    sample(s: { fullscreen: boolean; gameRunning: boolean }, now: number): void;
    setManual(on: boolean, now: number): void;
    hotkey(now: number): boolean;   // true — начал показ
    rendererIdle(now: number): void;
    tick(now: number): void;
    readonly active: boolean; readonly reason: QuietReason; readonly peeking: boolean; readonly manual: boolean;
  }
  ```

Правила (условие авто = `(fullscreen && autoFullscreen) || gameRunning`):
- **Вход в авто.** Условие истинно в каждом замере не меньше `QUIET_ENTER_MS`. Один ложный замер сбрасывает отсчёт.
- **Выход из авто.** Условие ложно непрерывно `QUIET_EXIT_MS` и `manual === false`.
- **`setManual(true)`** — вход сразу.
- **`setManual(false)`:**
  - условие авто сейчас истинно → остаётся активным с `reason 'auto'`;
  - иначе выход сразу.
- **Вход.** По порядку `interrupt()`, `hide()`, `unloadModels()`. Лог `[quiet] on (auto|manual)`. Повторный вход в уже активный режим ничего не вызывает.
- **Выход.**
  - `show(false)`, `loadModels()`, `ended(now − начало)`;
  - лог `[quiet] off after <N> min`;
  - показ и отложенная выгрузка сбрасываются.
- **`hotkey`.**
  - Активен и нет показа:
    - `show(true)`, `wake()`;
    - показ начат в `now`;
    - отложенная выгрузка отменяется;
    - возвращает `true`.
  - Иначе возвращает `false` и ничего не вызывает.
- **`rendererIdle`** при показе: `hide()`, показ окончен, выгрузка через `PEEK_UNLOAD_MS`.
- **`tick`:**
  - показ дольше `PEEK_MAX_MS` → как `rendererIdle`;
  - срок выгрузки наступил → `unloadModels()`, один раз.
- **Выход во время показа:** только `show(false)`, без `hide()`.

- [ ] **Step 1: Тесты** (фейковые deps пишут вызовы в массив)

```ts
it('3 s of fullscreen enters quiet mode', () => {
  // sample fullscreen true на 0, 1500, 3000 → active на 3000, вызовы ['interrupt','hide','unloadModels']
});
it('a non-fullscreen sample restarts the countdown', () => { /* true 0, false 1500, true 3000, true 4500 → не active; true 6000 → active */ });
it('autoFullscreen off ignores fullscreen but not games', () => { /* ... */ });
it('a short Alt+Tab out of the game does not show her', () => {
  // active; false-замеры до +29_000 → show не вызван; снова true → всё ещё active
});
it('30 s without fullscreen exits and reports how long it lasted', () => {
  // вход на 3000; false с 600_000 до 630_000 → ['show(false)','loadModels','ended(627000)']
});
it('a listed game keeps quiet mode without fullscreen', () => { /* gameRunning true, fullscreen false → active, не выходит */ });
it('manual mode', () => {
  // setManual(true) → active, reason 'manual'; ложные замеры 60 с → active; setManual(false) → выход сразу
  // setManual(false) при fullscreen → active, reason 'auto'
});
it('the hotkey peeks and she hides again when the renderer is idle', () => {
  // hotkey → true, ['show(true)','wake']; ещё раз hotkey → false; rendererIdle(10_000) → 'hide'
  // tick(129_999) → нет unloadModels; tick(130_000) → 'unloadModels' один раз
});
it('another peek cancels the pending unload', () => { /* ... */ });
it('a peek without an idle report ends after 2 minutes', () => { /* hotkey на 0, tick(120_000) → 'hide' */ });
it('leaving quiet mode while peeking only restores the window', () => { /* ... show(false), без hide */ });
it('the hotkey outside quiet mode does nothing', () => { /* hotkey → false, вызовов нет */ });
```

- [ ] **Step 2: FAIL** — `npm.cmd test -- src/main/quiet`
- [ ] **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: quiet mode state machine`

---

### Task 11: Renderer: ходы main, очередь уведомлений, «я свободен»

**Files:**
- Modify: `src/shared/types.ts`, `src/shared/notices.ts`, `src/shared/ipc.ts`, `src/preload/index.ts`, `src/renderer/src/ui/reply-gate.ts`, `bubble.ts`, `chat-controller.ts`, `chat-input.ts` (если нужен колбэк закрытия без отправки), `src/renderer/src/main.ts`
- Create: `src/renderer/src/ui/notice-queue.ts`
- Test: `reply-gate.test.ts`, `notice-queue.test.ts`, `bubble.test.ts`, `src/main/voice/hotkey-capture.test.ts`

**Interfaces:**
- Consumes: `TurnStartEvent` (Task 7).
- Produces:
  ```ts
  // types.ts
  export interface Notice { text: string; emotion: Emotion; holdMs?: number }
  // notices.ts
  NOTICE_HOTKEY_PROMPT получает holdMs: 15000
  // ipc.ts
  overlayIdle: 'overlay:idle' // renderer → main, без данных
  // preload NekoApi
  reportIdle(): void;
  // reply-gate.ts
  ReplyGate.beginMain(requestId: number): boolean; // берёт ход, только если нет отправки в пути
  // notice-queue.ts
  export const MAX_QUEUED_NOTICES = 3;
  export class NoticeQueue { post(n: Notice, replyActive: boolean): Notice | null; next(): Notice | null; clear(): void }
  // bubble.ts
  export function noticeHideDelayMs(text: string, holdMs?: number): number; // max(bubbleHideDelayMs(text), holdMs ?? 0)
  SpeechBubble.finish(minMs?: number): void;
  SpeechBubble.onHide(cb: () => void): void; // только скрытие по таймеру, не hideNow()
  // chat-controller.ts, интерфейс Chat
  readonly bubbleVisible: boolean;
  setListening(on: boolean): void;
  ```

Поведение `chat-controller`. Это склейка без юнит-тестов, проверяется вручную.
- **Что сейчас в облачке:** `showing: 'none' | 'reply' | 'notice'`. `submit()` → `'reply'`.
- **«Занят»** = открыто поле ввода, или идёт запись (`setListening(true)`), или видно облачко.
- **Событие `start`:**
  - если занят или `gate.beginMain(id)` вернул `false` — ход не показывается;
  - иначе `turn.begin()`, `waiting = false`, эмоция `neutral`, `showing = 'reply'`;
  - облачко появляется только с первым `text`. Пустой ход ничего не показывает и сразу считается «я свободен».
- **Остальные события** идут через `gate.accept` как раньше.
- **`notice(n)`:**
  - `queue.post(n, showing === 'reply')`;
  - если вернулось уведомление — показать: `show`, `setText`, эмоция, `bubble.finish(n.holdMs)`, `showing = 'notice'`;
  - новое уведомление заменяет текущее уведомление сразу.
- **`bubble.onHide`:**
  - `showing = 'none'`;
  - `queue.next()` есть → показать его;
  - иначе, если не занят → `window.neko.reportIdle()`.
- **Закрытие поля ввода без отправки при скрытом облачке** → `reportIdle()`.
- **`main.ts`:** `onListening` кроме бейджа вызывает `chat.setListening(on)`.

- [ ] **Step 1: Тесты**

```ts
// reply-gate.test.ts
it('beginMain takes the turn when nothing is pending', () => {
  const g = new ReplyGate();
  expect(g.beginMain(5)).toBe(true);
  expect(g.accept({ type: 'text', delta: 'x', requestId: 5 })).toHaveLength(1);
  expect(g.accept({ type: 'text', delta: 'y', requestId: 4 })).toHaveLength(0);
});
it('a pending submit wins over a main turn', () => {
  // beginSubmit(); beginMain(7) → false; события 7 отбрасываются; resolve(ticket, 8) и события 8 проходят
});
it('a submit drops the main turn', () => { /* beginMain(5); beginSubmit(); события 5 → [] */ });
// notice-queue.test.ts
it('shows at once when no reply is active', () => expect(new NoticeQueue().post(n1, false)).toBe(n1));
it('waits for the reply, keeps the newest three', () => {
  // post(n1..n4, true) → все null; next() → n2, n3, n4, null
});
it('clear empties the queue', () => { /* ... */ });
// bubble.test.ts
it('notices can ask to stay longer', () => {
  expect(noticeHideDelayMs('Press the new key… (Esc to cancel)', 15000)).toBe(15000);
  expect(noticeHideDelayMs('Hi')).toBe(4000);
});
// hotkey-capture.test.ts
it('the prompt stays as long as the capture waits', () => expect(NOTICE_HOTKEY_PROMPT.holdMs).toBe(CAPTURE_TIMEOUT_MS));
```

- [ ] **Step 2: FAIL** — `npm.cmd test -- src/renderer src/main/voice/hotkey-capture.test.ts`
- [ ] **Step 3: Реализовать.** В main пока нет обработчика `overlay:idle`. `send` без слушателя безвреден, обработчик появится в Task 14.
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: renderer shows main-started turns, queues notices, reports idle`

---

### Task 12: Тихая речь, «ничего не услышала», дрёма

**Files:**
- Modify: `src/renderer/src/voice/vad.ts`, `voice-input.ts`, `src/shared/notices.ts`, `src/shared/ipc.ts`, `src/preload/index.ts`, `src/renderer/src/scene/life.ts`, `src/renderer/src/main.ts`
- Create: `src/renderer/src/scene/doze.ts`
- Test: `vad.test.ts`, `voice-input.test.ts`, `doze.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // vad.ts
  export const MIN_THRESHOLD = 0.006;    // было 0.01
  export const SPEECH_WINDOW_MS = 400;   // речь началась: в последних 400 мс голоса ≥ minSpeechMs (150)
  // notices.ts
  export const NOTICE_HEARD_NOTHING: Notice = { emotion: 'annoyed', text: "Hmph, I didn't hear anything. Try again, a little louder." };
  // ipc.ts
  doze: 'app:doze' // main → renderer, boolean
  // preload NekoApi
  onDoze(cb: (on: boolean) => void): () => void;
  // doze.ts
  export const DOZE_CLOSE_S = 1.5, DOZE_OPEN_S = 0.3, DOZE_HEAD_DEG = 8;
  export class Doze { set(on: boolean): void; update(dt: number): number } // 0 бодрая .. 1 спит, линейно
  // life.ts
  Life.setDozing(on: boolean): void;
  ```

Правила:
- **VAD.** Порог = `max(MIN_THRESHOLD, floor * 3)`. Вместо «150 мс подряд» — «≥ 150 мс голоса в скользящем окне 400 мс». Конец речи и `no-speech` прежние.
- **`VoiceInput`.** `no-speech` и `stop()` → `null` теперь показывают `NOTICE_HEARD_NOTHING`. Отмена записи и `onListening(false)` как раньше.
- **`life.ts`.**
  - Вес моргания = `max(blink, doze)`.
  - Голова опускается на `DOZE_HEAD_DEG × doze`.
  - Слежение за курсором ослабевает в `(1 − doze)`.
- **`main.ts`.** Хранит флаг из `onDoze`. Каждый кадр — `life.setDozing(dozing && !chat.bubbleVisible)`: пока она говорит, она бодрая.

- [ ] **Step 1: Тесты**

```ts
// vad.test.ts (хелпер feed из файла)
it('quiet speech from the hands-on log is heard', () => {
  // калибровка 300 мс на 0.0001; затем 1200 мс кадрами 30 мс: 0.015, 0.004, 0.015, 0.004… → в состояниях есть 'speaking'
});
it('the threshold floor is 0.006', () => { /* калибровка 0.0001; 300 мс на 0.008 → 'speaking' */ });
it('keyboard clicks still do not add up', () => {
  // калибровка 0.0001; 6 с: каждый 7-й кадр 0.05, остальные 0.0001 → конец 'no-speech'
});
// существующие тесты VAD остаются зелёными без правок
// voice-input.test.ts: тесты 'no-speech cancels quietly' и 'null recording is not submitted' меняются:
//   теперь notice(NOTICE_HEARD_NOTHING) вызван ровно один раз, submit не вызван
// doze.test.ts
it('closes in 1.5 s and opens in 0.3 s', () => {
  const d = new Doze(); d.set(true);
  expect(d.update(0.75)).toBeCloseTo(0.5); expect(d.update(0.75)).toBeCloseTo(1); expect(d.update(1)).toBe(1);
  d.set(false); expect(d.update(0.15)).toBeCloseTo(0.5); expect(d.update(1)).toBe(0);
});
```

- [ ] **Step 2: FAIL** — `npm.cmd test -- src/renderer`
- [ ] **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: hear quiet speech, say when nothing was heard, doze`

---

### Task 13: Цикл событий (сборка)

**Files:**
- Create: `src/main/events/event-loop.ts`
- Test: `src/main/events/event-loop.test.ts`

**Interfaces:**
- Consumes:
  - `Win32Probe`, `isFullscreenWindow`, `isFullscreenState`, `isDoNotDisturb` (Task 2);
  - трекеры, `isIgnored`, `APP_EVENT_EXEMPT` (Tasks 3–4);
  - `Director`, `SNOOZE_MS` (Task 6);
  - `QuietMode` (Task 10);
  - `EventSpeaker.speak` (Task 8).
- Produces:
  ```ts
  export const FAST_POLL_MS = 1500, SLOW_POLL_MS = 5000, QUIET_END_MIN_MS = 600_000;
  export interface LoadSampler { sample(): { cpu: number; freeRam: number } }
  export function createLoadSampler(): LoadSampler; // os.cpus() между вызовами + os.freemem()/os.totalmem(); первый вызов cpu = 0
  export interface EventLoopDeps {
    probe: Win32Probe | null; idleMs(): number; load: LoadSampler; now(): number; date(): Date; selfPid: number;
    events: EventsSettings; quietSettings: QuietSettings; presence: PresenceTracker; director: Director;
    speaker: { speak(e: PcEvent): Promise<boolean> };
    quiet: Pick<QuietMode, 'sample' | 'tick' | 'active'>;
    runner: { readonly busy: boolean; readonly lastUserTurnAt: number };
    setDozing(on: boolean): void; log(line: string): void;
  }
  export class EventLoop {
    constructor(deps: EventLoopDeps);
    pollFast(): void; pollSlow(): void;
    emit(e: PcEvent): void;            // внешние источники (загрузки)
    quietEnded(ms: number): void;      // ms ≥ QUIET_END_MIN_MS → emit({ kind: 'quiet-end', ms })
    userActive(): void;                // клавиша и т.п.: lastUserAt = now()
    snooze(on: boolean): void; readonly snoozed: boolean;
    setChattiness(c: Chattiness): void; readonly chattiness: Chattiness;
    activity(): Activity | null;
    start(): void; stop(): void;       // setInterval на FAST/SLOW; start() сразу делает pollSlow()
  }
  ```

Правила:
- **`pollFast`:**
  - `fg = probe?.foreground() ?? null`.
  - В `FocusTracker` уходит `null`, если `fg` нет, программа в игнор-листе (по имени или заголовку) или в `APP_EVENT_EXEMPT`. Иначе `{ app, title }`.
  - `fullscreen = (fg && isFullscreenWindow(fg, selfPid)) || isFullscreenState(lastState)`. Учитывается и окно из игнор-листа.
  - `quiet.sample({ fullscreen, gameRunning }, now)`, потом `quiet.tick(now)`, потом события трекера.
- **`pollSlow`:**
  - `apps = probe?.windowApps() ?? []`. `gameRunning` = есть ли в сыром `apps` имя из `quietSettings.games` (без учёта регистра).
  - В `AppTracker` идёт `apps` без программ из игнор-листа.
  - `presence.update(idleMs, date)`. Если сменилось `presence.dozing` — `setDozing`.
  - `LoadTracker`.
  - `lastState = probe?.notificationState() ?? 0`.
- **Каждое событие:**
  - `verdict = director.consider(e, now, state())`;
  - лог `[director] <kind>[ <app>] → <verdict>` — имя программы есть, заголовка нет;
  - `'speak'` → `void speaker.speak(e)`.
- **`state()`:**
  - `enabled` из настроек;
  - `chattiness` — текущая;
  - `quiet: quiet.active`;
  - `snoozedUntil`;
  - `doNotDisturb: isDoNotDisturb(lastState)`;
  - `busy: runner.busy`;
  - `lastUserAt: max(userActiveAt, runner.lastUserTurnAt)`.
- **`activity()`** — `FocusTracker.activity(now)`.

- [ ] **Step 1: Тесты** (фейковый `probe`, `Director` настоящий, `speaker` пишет вызовы, `quiet` — настоящий `QuietMode` с фейковыми deps)

```ts
it('works without win32', () => {
  // probe null: pollFast/pollSlow не бросают; presence даёт first-today → speak({ kind: 'first-today' })
});
it('ignored windows never reach the director or the prompt', () => {
  // fg KeePassXC.exe 100 с быстрых опросов → speak не вызван с app-focus; activity() null
  // fg msedge.exe с заголовком '… InPrivate' → то же
});
it('a new app after 90 s is spoken about', () => { /* fg chrome.exe с 1500 до 92_000 → speak({ kind: 'app-focus', app: 'chrome.exe', … }) */ });
it('only one line per poll', () => {
  // presence со store, где уже сегодняшний день (иначе первым заговорит first-today)
  // windowApps: [A, B] → [A] → [A, C]: в третьем pollSlow app-exit B и app-start C → speak вызван один раз
});
it('fullscreen for 3 s hides her; a long session ends with a comment', () => {
  // fg ровно на монитор → после 3 с quiet.active; quietEnded(660_000) → speak quiet-end; quietEnded(300_000) → нет
});
it('do-not-disturb blocks lines', () => { /* notificationState 1 → лог '→ dnd', speak не вызван */ });
it('a listed game counts', () => { /* windowApps ['EldenRing.exe'], games ['eldenring.exe'] → quiet.sample с gameRunning true */ });
it('dozing is reported on change only', () => { /* idle 300_000 → setDozing(true) один раз; idle 0 → setDozing(false) */ });
it('the hotkey counts as the user talking', () => { /* userActive(); событие через 30 с → '→ conversation' */ });
it('snooze', () => { /* snooze(true) → '→ snoozed'; snooze(false) → speak */ });
```

- [ ] **Step 2: FAIL** — `npm.cmd test -- src/main/events/event-loop.test.ts`
- [ ] **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: event loop wiring trackers, director, speaker and quiet mode`

---

### Task 14: Проводка в main, меню, трей

**Files:**
- Modify: `src/main/index.ts`, `src/main/brain/brain-ipc.ts` (возвращает runner), `src/main/overlay/overlay-window.ts` (опция `menu` вместо `menuItems` + Quit), `src/shared/ipc.ts`, `src/shared/notices.ts`, `src/preload/index.ts`, `src/renderer/src/main.ts`
- Create: `src/main/app-menu.ts`, `src/main/tray.ts`, `src/main/tray-icon.ts`
- Docs: `docs/plans/2026-12-11-stage-3-4-notes.md`, `docs/plans/2026-12-11-stage-1-2-notes.md` — пометить сделанное, новые заметки для плана 4
- Test: `src/main/app-menu.test.ts`, `src/main/tray-icon.test.ts`

**Interfaces:**
- Consumes: всё выше.
- Produces:
  ```ts
  // app-menu.ts
  export interface MenuState {
    quietActive: boolean; quietReason: QuietReason; snoozed: boolean; chattiness: Chattiness;
    voiceEnabled: boolean; silent: boolean; muteLabel: 'Mute sounds' | 'Mute voice'; muted: boolean;
  }
  export interface MenuActions { setQuiet(on: boolean): void; snooze(on: boolean): void; setChattiness(c: Chattiness): void; toggleMute(): void; changeHotkey(): void; quit(): void }
  export function buildMenu(s: MenuState, a: MenuActions): Electron.MenuItemConstructorOptions[];
  // tray-icon.ts
  export function trayIconBitmap(size: number): Buffer; // BGRA: розовый круг с двумя треугольными ушами, фон прозрачный
  // tray.ts
  export function createTray(menu: () => Electron.MenuItemConstructorOptions[]): Electron.Tray;
  // ipc.ts
  quietInterrupt: 'app:quiet-interrupt' // main → renderer: бросить текущий ответ (вход в тишину)
  // preload NekoApi
  onQuietInterrupt(cb: () => void): () => void;
  // notices.ts
  export const NOTICE_SNOOZE_ON: Notice = { emotion: 'sleepy', text: "Fine, I'll be quiet for an hour. Don't miss me." };
  export const NOTICE_SNOOZE_OFF: Notice = { emotion: 'neutral', text: "Okay, I'm back. Try not to bore me." };
  export function noticeChattiness(c: Chattiness): Notice;
  // quiet:  { emotion: 'annoyed', text: "Fine. I'll keep my comments to myself... mostly." }
  // normal: { emotion: 'neutral', text: "Normal it is. Don't get used to it." }
  // chatty: { emotion: 'happy',   text: 'You want to hear more from me? H-hmph. Fine.' }
  ```

Меню (`buildMenu`), сверху вниз:
1. `Quiet mode` — checkbox, `checked = quietActive`.
   - При `quietReason === 'auto'` подпись `Quiet mode (fullscreen)` и `enabled: false`.
   - Клик → `setQuiet(!(quietReason === 'manual'))`.
2. `Be quiet for an hour` — checkbox, `checked = snoozed`, клик → `snooze(!snoozed)`.
3. `Chattiness` — подменю из радио `Quiet` / `Normal` / `Chatty`, отмечена текущая.
4. Разделитель.
5. `Mute sounds` / `Mute voice` — только при `voiceEnabled && !silent`.
6. `Change hotkey…` — только при `voiceEnabled`.
7. Разделитель, `Quit`.

Проводка в `index.ts`:
1. **Создание частей.**
   - `probe = createWin32Probe(log)`.
   - `presence = new PresenceTracker({ longSessionHours: settings.events.longSessionHours, store: createPresenceStore(join(app.getPath('userData'), 'presence.json'), log) })`.
   - `director = new Director()`.
   - `picker = new LinePicker(loadEventLines(join(root, 'config', 'event-lines.json'), log))`.
2. **`runner`** = результат `registerBrainIpc`. `speaker = new EventSpeaker({ runner, modelLoaded: () => isModelLoaded(settings.ollama), picker, log })`.
3. **`quiet = new QuietMode({...}, { autoFullscreen: settings.quiet.autoFullscreen })`:**
   - `interrupt` → `runner.interrupt()`;
   - `hide` → отправить `quietInterrupt`, затем `win.hide()`;
   - `show(peek)` → `win.setAlwaysOnTop(true, peek ? 'screen-saver' : 'floating')`, `win.showInactive()`, `win.moveTop()`;
   - `unloadModels` → `unloadModel(settings.ollama)` и `helperClient.sttUnload()` (без await, ошибки в лог);
   - `loadModels` и `wake` → `warmUpModel(settings.ollama)` и `helperClient.sttLoad()`;
   - `ended(ms)` → `loop.quietEnded(ms)`.
4. **Цикл.**
   - `loop = new EventLoop({... selfPid: process.pid, idleMs: () => powerMonitor.getSystemIdleTime() * 1000, load: createLoadSampler(), setDozing: (on) => send(IPC.doze, on) })`.
   - `loop.start()`, на `will-quit` — `loop.stop()`.
   - Системный промпт берёт `activity: loop.activity()` через позднее замыкание: `loop` объявлен через `let` до `Conversation`.
5. **Горячая клавиша.** Сначала `loop.userActive()` и `quiet.hotkey(Date.now())`, потом прежняя логика (`listen` / `waking` / `no-ears`).
6. **`ipcMain.on(IPC.overlayIdle, (e) => …)`.** Только от `win.webContents` → `quiet.rendererIdle(Date.now())`.
7. **Загрузки.**
   - `watchDownloads(app.getPath('downloads'), (file) => loop.emit({ kind: 'download-done', file }), log)`.
   - `close()` на выходе.
8. **Меню.**
   - Одно `buildMenu` для контекстного меню оверлея (`createOverlayWindow({ menu })`) и для трея (`createTray(menu)`). Трей уничтожается на выходе.
   - `setChattiness(c)`:
     - `loop.setChattiness(c)`;
     - `saveSetting(settingsPath, 'events', 'chattiness', c)` в try/catch (ошибка → `console.warn`);
     - `notices.post(noticeChattiness(c))`.
   - `snooze(on)` → `loop.snooze(on)` и `NOTICE_SNOOZE_ON` / `NOTICE_SNOOZE_OFF`.
   - `setQuiet(on)` → `quiet.setManual(on, Date.now())`.
9. **Помощник (I2).**
   - `helper.ready.then(...).catch(...)` — бросок считается `null`. Каждое `send` проверяет `win.isDestroyed()`.
   - Затем `new HealthWatcher({ ping: () => helperClient.health(), onChange, setTimer, log }).start(h)`.
   - `onChange(h)`:
     - `const was = voice.sttReady; voice.setHealth(h)`;
     - лог одной строкой как при старте;
     - если `!was && voice.sttReady` и при старте было показано `NOTICE_NO_EARS` → `notices.post(noticeEarsReady(capture?.current ?? null))`.
10. **Renderer (`main.ts`).** `onQuietInterrupt(() => chat.interrupt())`.
11. **Заметки.**
    - В `2026-12-11-stage-3-4-notes.md` и `2026-12-11-stage-1-2-notes.md` у сделанных пунктов приписать «(сделано в плане 3)».
    - Добавить раздел «Заметки для плана 4» с пунктами:
      - болтливость, игнор-лист и игры — в окне настроек;
      - «не беспокоить» Windows (Focus Assist) не читается официальным API, сейчас учитываются только `QUNS 1/6`;
      - UWP-программы видны как `ApplicationFrameHost.exe`;
      - трей минимальный;
      - запись настроек атомарная, но `1.0` всё ещё превращается в `1`.
    - Перенести туда же пункты, которые план 3 не берёт:
      - флаг `forced` с несколькими писателями;
      - различение «клавиша занята» и «некорректная строка»;
      - громкость и «замолчать» в трее с сохранением.

- [ ] **Step 1: Тесты**

```ts
// app-menu.test.ts
const s: MenuState = { quietActive: false, quietReason: 'off', snoozed: false, chattiness: 'normal', voiceEnabled: true, silent: true, muteLabel: 'Mute voice', muted: false };
it('lists the items in order', () => {
  expect(buildMenu(s, a).map((i) => i.label ?? i.type)).toEqual(['Quiet mode', 'Be quiet for an hour', 'Chattiness', 'separator', 'Change hotkey…', 'separator', 'Quit']);
});
it('shows Mute only when there is sound', () => { /* silent false → 'Mute voice' стоит перед 'Change hotkey…' */ });
it('fullscreen quiet mode cannot be switched off from the menu', () => {
  const q = buildMenu({ ...s, quietActive: true, quietReason: 'auto' }, a)[0];
  expect(q).toMatchObject({ label: 'Quiet mode (fullscreen)', checked: true, enabled: false });
});
it('chattiness is a radio submenu that calls back', () => {
  // submenu: Quiet/Normal/Chatty, checked у Normal; click у Quiet → a.setChattiness('quiet')
});
it('snooze toggles', () => { /* click → a.snooze(true); при snoozed → a.snooze(false) */ });
// tray-icon.test.ts
it('draws an opaque body on a transparent background', () => {
  const b = trayIconBitmap(32);
  expect(b.length).toBe(32 * 32 * 4);
  const alpha = (x: number, y: number) => b[(y * 32 + x) * 4 + 3];
  expect(alpha(16, 20)).toBe(255);
  expect(alpha(0, 31)).toBe(0);
});
```

- [ ] **Step 2: FAIL** — `npm.cmd test -- src/main/app-menu.test.ts src/main/tray-icon.test.ts`
- [ ] **Step 3: Реализовать проводку по списку выше**
- [ ] **Step 4: PASS + 4 проверки. Сборка оставила koffi внешним:**

Run: `npm.cmd run build; Select-String -Path out\main\index.js -Pattern 'require\("koffi"\)' -Quiet`
Expected: `True`

- [ ] **Step 5: Коммит** `feat: wire events, director, quiet mode, tray and menu`

---

## Ручная проверка с пользователем (после финального ревью)

Запуск: `Set-Location "C:\Users\dut1v\Documents\claude works\neko-companion"; npm.cmd run dev`. В логе ищем строки `[director]` и `[quiet]`.

1. **Приветствие.** Первый запуск за день — одна реплика-приветствие. Перезапуск в тот же день — без приветствия.
2. **Смена окна.**
   - Переключиться в другую программу и пробыть там 2 мин — она комментирует.
   - Частые Alt+Tab — молчит. В логе `→ gap` / `→ cooldown`.
3. **Программы.** Открыть и закрыть Блокнот — реплика или понятная причина в логе.
4. **Загрузка.** Скачать файл в браузере — «Your download finished».
5. **Дрёма.** Не трогать мышь и клавиатуру 5+ мин — глаза закрыты, голова опущена. Вернуться — просыпается, может сказать «Where were you?!».
6. **Полный экран.**
   - Видео на весь экран (YouTube, F) — через ~3 с она пропадает, `nvidia-smi` показывает освобождённую видеопамять; в Диспетчере задач у процесса GPU Electron нагрузка на видеокарту падает, пока она спрятана.
   - Нажать `` ` `` — она появляется поверх видео, отвечает и прячется.
   - Выйти из полного экрана — через ~30 с она возвращается.
7. **Меню и трей.**
   - Правый клик: «Quiet mode» вкл/выкл, «Be quiet for an hour», «Chattiness». После перезапуска болтливость та же.
   - Значок в трее показывает то же меню, пока она спрятана.
8. **Приватность.** InPrivate-окно Edge, KeePass и приватное окно Zen (в его заголовке должно быть одно из слов игнор-листа) — никаких реплик. В логе только имя программы, без заголовка.
9. **Тихая речь.** Сказать что-то тихо — либо распознано, либо «I didn't hear anything».
10. **Уведомление во время ответа.** Открыть «Change hotkey…», пока она отвечает: подсказка появляется после ответа и держится ~15 с.
11. **Обычное окно Zen.** Если Mochi прячется, когда Zen на весь экран, и это не нужно — добавить `zen.exe` в `quiet.ignoreFullscreenApps` (`config/settings.json`).
