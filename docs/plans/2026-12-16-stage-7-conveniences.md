# Neko Companion: этап 7 (удобства). План реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mochi запускается ярлыком с рабочего стола без чёрного окна (и, если включить, вместе с Windows), всё настраивается в окне настроек, память можно очистить, а `setup.ps1` ставит её на чистый компьютер.

**Architecture:**
- **Запуск без консоли.** Ярлык и автозапуск запускают `node_modules\electron\dist\electron.exe "<корень>"` на собранном `out/`. Лог пишется в файл `%APPDATA%\neko-companion\logs\mochi.log`. Если исходники новее сборки, main при старте один раз пересобирает (`npm.cmd run build`) и перезапускается. «Запустить Mochi.cmd» (режим разработки с логом в окне) остаётся.
- **Настройки.** Новое окно (вторая страница renderer и свой preload) работает через `SettingsService` в main.
  - Сервис проверяет изменения, пишет `config/settings.json` атомарно одной записью и меняет живой объект `settings` на месте. Те, кто читает его на лету, сразу видят новое.
  - Что нельзя применить на лету, помечается «после перезапуска», и окно предлагает кнопку **Restart now**.
- **Файл характера** перечитывается, когда меняется его время изменения: правка `character.md` действует со следующей реплики.
- **Меню** (трей и правый клик) получает пункт **Settings…**.
- **`setup.ps1`** проверяет и ставит всё по шагам, спрашивая перед каждым. В конце собирает приложение и создаёт ярлык с иконкой-кошкой.

**Tech Stack:** Electron 45 (`BrowserWindow`, `dialog`, `shell`, `app.setLoginItemSettings`, `app.relaunch`), electron-vite (вторые входы preload и renderer), TypeScript, vitest, PowerShell 5.1 (`WScript.Shell` для ярлыка). Новых зависимостей нет.

**Spec:** `docs/2026-12-11-design.md`:
- 7.9 — трей и настройки;
- 7.10 — первая установка;
- 3 — запуск через ярлык, без установщика;
- 9 — приватность;
- 10 — этап 7;
- 13 — автозапуск по умолчанию выключен, `setup.ps1` спрашивает перед каждым скачиванием.

Хвосты:
- «Заметки для плана 4» и «Заметки для плана 5» в `docs/plans/2026-12-11-stage-3-4-notes.md`;
- «Заметки для плана 4» в `docs/plans/2026-12-11-stage-1-2-notes.md`: BOM в `settings.json`, `npm.cmd`, `Menu.setApplicationMenu(null)`, ошибки конфига в облачке, настройки с событиями, IPC с проверкой отправителя.

**Место:** новая ветка `stage-7` от `main` (fb488b5), в самом репозитории, без отдельного worktree (как в планах 1–4).

## Решения этого плана (принял Claude, пользователь может поправить)

- **Язык окна настроек** — английский, как у меню. Реплики Mochi тоже на английском.
- **Голоса и громкости в настройках нет**: Mochi молчит по решению пользователя (`voice.mode: 'silent'`). Горячая клавиша в окне показывается, а меняется кнопкой **Change…**, которая запускает уже существующий захват клавиши.
- **«Показать/спрятать» из дизайна 7.9** — это существующий пункт **Quiet mode**: он прячет её. Отдельный пункт не добавляется.
- **Автозапуск** по умолчанию выключен. Он пишется в реестр Windows через `app.setLoginItemSettings` и живёт там, а не в `settings.json`.
- **Очистка памяти** — две кнопки:
  - **Forget conversations**: история и сводки;
  - **Forget facts**: факты.

  Каждая спрашивает подтверждение. Напоминания не трогаются.
- **Добавить открытую программу** (по просьбе пользователя). У трёх списков программ (игнор-лист, игры, полноэкранные исключения) есть выпадающий список **Add a running app…**. В нём имена файлов программ, у которых сейчас есть окна; выбор дописывает строку в список. Заголовки окон в окно настроек не попадают, только имена `.exe`.
- **Иконка ярлыка** — та же кошачья голова, что в трее. Генерируется скриптом в `resources/mochi.ico` и хранится в git.
- **Не в этом плане:**
  - `interrupt(id)` (M5) и модуль состояния чат-контроллера (M14);
  - «Не беспокоить» Windows;
  - имена UWP;
  - снимок второго монитора;
  - «пробел памяти» между сводкой и последними 20;
  - отложенные мелочи этапа 6.

  Они переезжают в заметки (Task 10).

## Global Constraints

- **Окружение.**
  - Корень `C:\Users\dut1v\Documents\claude works\neko-companion` (в пути есть пробел), ветка `stage-7`.
  - Windows 11, PowerShell 5.1: `&&` нет, звать `npm.cmd` / `npx.cmd`; в каждом вызове PowerShell обновлять PATH из Machine+User.
  - Python — только `helper\.venv\Scripts\python.exe`.
- **Файлы.**
  - Не-ASCII писать только инструментами Write/Edit, UTF-8 без BOM.
  - `.ps1` и `.cmd` — только ASCII: PowerShell 5.1 читает файл без BOM как ANSI.
  - Экранирование `\uFEFF` в коде писать скриптом, а не инструментом Edit.
- **Коммиты.**
  - Автор — локальная идентичность «Neko Companion Dev» `<neko-dev@localhost>`, её не менять.
  - Сообщение заканчивается пустой строкой и `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Почту пользователя никуда не писать.
- **Проверки в конце каждой задачи:** `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:helper` — все зелёные; в `out/main/index.js` остаётся `require("koffi")`.
- **Не запускать.**
  - Приложение Mochi не запускать: пользователь держит его открытым.
  - `setup.ps1` запускать только с `-DryRun`: без него он ставит программы и создаёт ярлык на рабочем столе пользователя.
  - Короткие проверки на «чистом» Electron (`node_modules\electron\dist\electron.exe <скрипт.cjs>`) можно; всё, что они создали, они же убирают.
- **Тексты.**
  - Меню и окно настроек — на английском, коротко.
  - Реплики Mochi (уведомления) — на английском, в её тоне.
- **Приватность (дизайн 9).**
  - Лог (и консоль, и файл) никогда не содержит слов пользователя, заголовков окон, аргументов инструментов, картинок и путей из `tools.extraApps`.
  - Лог-файл лежит только в `userData\logs`.
- **Файл настроек.**
  - Запись атомарная (временный файл и `rename`), без BOM, `JSON.stringify(obj, null, 2) + '\n'`.
  - Неизвестные ключи и чужие секции (`ollama`, `voice`) сохраняются.
  - Если файл нельзя безопасно переписать, он остаётся нетронутым, а пользователь видит ошибку.
- **IPC окна настроек.**
  - Обработчики регистрируются один раз.
  - Каждый проверяет, что отправитель — `webContents` текущего окна настроек: чужой отправитель получает отказ, данные не меняются.
  - Данные от страницы проверяются в main, ничему от страницы не доверять.
- **Окно настроек:**
  - `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`;
  - навигация и новые окна запрещены;
  - CSP как у оверлея.
- **Опасное — только с подтверждением.** Очистка памяти спрашивает через `dialog.showMessageBox`.
- **Время и таймеры** — подменяемые (`now`, `setTimer`), как в планах 3–4.

## Review Focus

1. **`settings.json` правили руками** (лишние ключи, BOM, странные секции). Сохранение из окна меняет только тронутые поля, всё остальное остаётся как было. Тесты: Task 2 (запись), Task 3 (неизменённая форма ничего не пишет).
2. **Сохранить не получилось** (файл заблокирован, только для чтения, в нём битый JSON). Окно показывает ошибку, а ни файл, ни живые настройки не меняются. Тест: Task 3.
3. **Очистка памяти во время ответа или сводки.** Старая реплика или сводка не возвращается в базу после очистки. Тесты: Task 4 (сводка в полёте, `clearHistory` во время ответа).
4. **Запуск при устаревшей или отсутствующей сборке.** Ровно одна пересборка и перезапуск. Неудачная сборка — работаем на старой и говорим об этом. Цикла перезапусков не бывает. Тесты: Task 5.
5. **Путь с пробелом** (`claude works`). Автозапуск и ярлык запускают правильную папку. Проверки: Task 5 (живая проверка значения в реестре), Task 9 (`-DryRun` печатает точные цель и аргументы ярлыка).

## Карта файлов

| Файл | Что | Задача |
|---|---|---|
| `src/main/file-log.ts` | лог-файл с ротацией, дублирование консоли | 1 |
| `src/main/brain/character-file.ts` | `character.md` с перечитыванием по mtime | 1 |
| `src/shared/settings.ts` | общие проверки полей (используются и при загрузке, и при сохранении) | 2 |
| `src/main/settings-file.ts` | запись нескольких полей за раз | 2 |
| `src/main/settings/settings-patch.ts` | проверка изменений из окна | 2 |
| `src/main/settings/settings-service.ts` | применение настроек | 3 |
| `src/main/memory/*`, `src/main/brain/conversation.ts` | очистка памяти | 4 |
| `src/main/launch/login-item.ts`, `src/main/launch/build-check.ts` | автозапуск, свежесть сборки | 5 |
| `src/main/settings/settings-ipc.ts`, `settings-window.ts`, `src/preload/settings.ts` | окно настроек: main и мост | 6 |
| `src/renderer/settings.html`, `src/renderer/src/settings/*` | страница настроек | 7 |
| `src/main/brain/turns.ts` | сторож зависшего хода | 8 |
| `scripts/setup.ps1`, `Установить Mochi.cmd`, `scripts/make-icon.ts`, `src/main/icon-file.ts`, `resources/mochi.ico` | установка, иконка, ярлык | 9 |
| `src/main/index.ts`, `src/main/app-menu.ts`, заметки | проводка, меню, заметки | 10 |

---

### Task 1: Лог в файл и ошибки конфига в облачке

**Files:**
- Create: `src/main/file-log.ts`, `src/main/brain/character-file.ts`
- Modify: `src/main/brain/turns.ts` (лог `heard`), `src/shared/notices.ts`, `src/main/index.ts`
- Test: `src/main/file-log.test.ts`, `src/main/brain/character-file.test.ts`, `src/main/brain/turns.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // file-log.ts
  export const LOG_MAX_BYTES = 1_000_000;
  export interface LogFs { mkdir(dir: string): void; size(path: string): number | null; append(path: string, text: string): void; rename(from: string, to: string): void }
  export interface FileLog { readonly path: string; write(line: string): void }
  export function createFileLog(dir: string, fs?: LogFs, now?: () => Date): FileLog; // dir\mochi.log; старый — dir\mochi.old.log
  export function teeConsole(log: FileLog): void; // console.log/info/warn/error пишут ещё и в файл
  // character-file.ts
  export class CharacterFile {
    constructor(path: string, deps: { read(path: string): string; mtime(path: string): number | null; onBroken(): void; log(l: string): void });
    get(): CharacterSheet;
  }
  // notices.ts
  export const NOTICE_CHARACTER_BROKEN: Notice; // { emotion: 'annoyed', text: "My character file is broken, so I'm acting on autopilot. Fix config/character.md, dummy." }
  export const NOTICE_NO_MODEL: Notice;         // { emotion: 'sad', text: 'No brain model is set in my settings. Run the setup again, okay?' }
  ```

Правила:
- **Строка файла:** `YYYY-MM-DD HH:MM:SS.mmm <LEVEL> <текст>\n`.
  - Уровни: пусто для `log`/`info`, `WARN` для `warn`, `ERROR` для `error`.
  - Текст — `util.format(...args)`, как у консоли.
- **Ротация.**
  - При создании и при каждой записи: если файл уже ≥ `LOG_MAX_BYTES`, он переименовывается в `mochi.old.log` (старый `.old` заменяется).
  - Ошибка файловой системы никогда не бросается наружу: лог просто молчит.
- **`teeConsole`** вызывается один раз, первым делом в `index.ts`, после замка одного экземпляра.
- **`[voice] heard …`** больше не пишет слова: `[voice] heard (<lang>, <ms> ms, <N> chars)`.
- **`CharacterFile.get()`:**
  - перечитывает файл, только когда изменился mtime;
  - если чтение или `parseCharacter` бросает, остаётся последний хороший лист; если хорошего не было — `{ name: 'Mochi', body: '' }`;
  - `onBroken()` вызывается один раз на каждое новое сломанное состояние (тот же сломанный mtime — повторно не вызывается);
  - лог: `[brain] character.md is broken: <message>`.
- **Проводка в `index.ts`:**
  - `Menu.setApplicationMenu(null)` в `whenReady`;
  - `systemPrompt` берёт `characterFile.get()` вместо листа, загруженного при старте;
  - `onBroken` и пустой `ollama.model` дают уведомления. Они отправляются после первого `rendererReady`, как `NOTICE_MEMORY_BROKEN`; при сломанном характере на старте — тоже.

- [ ] **Step 1: Тесты**

```ts
it('writes timestamped lines with levels', () => { /* fake fs, fixed now → '2026-12-16 19:05:01.123 WARN x\n' */ });
it('rotates to mochi.old.log at 1 MB, on start and while writing', () => { /* ... */ });
it('never throws when the file system fails', () => { /* append бросает → write() молчит */ });
it('teeConsole keeps console output and adds the file line', () => { /* ... */ });
it('reloads the character only when the file changes', () => { /* read вызван 1 раз при том же mtime, 2 раза после смены */ });
it('keeps the last good character and reports a broken file once', () => { /* сломанный mtime дважды → onBroken 1 раз; новый сломанный → ещё раз */ });
it('falls back to Mochi when the first read fails', () => { /* ... */ });
// turns.test.ts
it('logs what was heard without the words', async () => { /* лог содержит "(ru, 12 ms, 6 chars)" и не содержит текст */ });
```

- [ ] **Step 2: FAIL**, **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: log file and config errors in the bubble`

---

### Task 2: Проверка и запись нескольких настроек

**Files:**
- Modify: `src/shared/settings.ts`, `src/main/settings-file.ts`, `src/shared/types.ts`
- Create: `src/main/settings/settings-patch.ts`
- Test: `src/shared/settings.test.ts`, `src/main/settings-file.test.ts`, `src/main/settings/settings-patch.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // types.ts (общие с renderer)
  export interface SettingsForm {
    userName: string; vrmPath: string; chattiness: Chattiness; eventsEnabled: boolean;
    ignoreApps: string[]; ignoreTitleWords: string[]; longSessionHours: number;
    games: string[]; ignoreFullscreenApps: string[]; autoFullscreen: boolean;
    toolsEnabled: boolean; searchUrl: string; extraApps: Record<string, string>;
    autostart: boolean;
  }
  export type SettingsField = keyof SettingsForm;
  export type SettingsPatch = Partial<SettingsForm>;
  export interface MemoryCounts { messages: number; facts: number; persistent: boolean }
  export interface SettingsView { form: SettingsForm; hotkey: string | null; memory: MemoryCounts; canRestart: boolean }
  export type SaveResult =
    | { ok: true; restartNeeded: boolean; warning?: string }
    | { ok: false; errors: Partial<Record<SettingsField, string>>; message?: string };
  // settings.ts — правила, которыми пользуются и loadSettings, и проверка изменений
  export function isChattiness(v: unknown): v is Chattiness;
  export function isLongSessionHours(v: unknown): v is number;        // конечное число 0.5..12
  export function isExtraAppPath(v: unknown): v is string;            // абсолютный путь Windows к .exe/.lnk
  export function cleanList(v: string[]): string[];                   // trim, без пустых, без повторов (без учёта регистра)
  // settings-file.ts
  export type SettingPath = [string] | [string, string];
  export interface SettingChange { path: SettingPath; value: unknown }
  export function withSettings(raw: string | null, changes: SettingChange[]): string | null;
  export function saveSettings(path: string, changes: SettingChange[]): void; // атомарно; бросает, если нельзя
  // withSetting/saveSetting остаются обёртками над ними (для клавиши и болтливости)
  // settings-patch.ts
  export const FIELD_PATHS: Record<Exclude<SettingsField, 'autostart'>, SettingPath>;
  export const RESTART_FIELDS: readonly SettingsField[]; // ['toolsEnabled', 'searchUrl', 'extraApps', 'longSessionHours']
  export function validatePatch(input: unknown, root: string, checkVrm: (fullPath: string) => string | null):
    { ok: true; patch: SettingsPatch } | { ok: false; errors: Partial<Record<SettingsField, string>> };
  export function formOf(s: Settings, autostart: boolean): SettingsForm;
  ```

`FIELD_PATHS`:
- `userName` → `['userName']`, `vrmPath` → `['vrmPath']`;
- `chattiness` / `eventsEnabled` / `ignoreApps` / `ignoreTitleWords` / `longSessionHours` → `['events', 'chattiness' | 'enabled' | 'ignoreApps' | 'ignoreTitleWords' | 'longSessionHours']`;
- `games` / `ignoreFullscreenApps` / `autoFullscreen` → `['quiet', 'games' | 'ignoreFullscreenApps' | 'autoFullscreen']`;
- `toolsEnabled` / `searchUrl` / `extraApps` → `['tools', 'enabled' | 'searchUrl' | 'extraApps']`.

Правила `validatePatch` (тексты ошибок дословно):
- `input` не объект → `{ ok: false, errors: {} }`. Неизвестные ключи отбрасываются молча.
- **`userName`:** строка; после `trim` ≤ 40 символов, без управляющих символов → иначе `Up to 40 characters, no line breaks.`
- **`vrmPath`:**
  - непустая строка; относительный путь разрешается от `root` (`resolveFromRoot`), и `checkVrm(полный путь)` вернул `null`; иначе текст от `checkVrm` или `Pick a .vrm file.`;
  - путь внутри корня проекта сохраняется относительным (`models/mochi.vrm`, прямые слэши), снаружи — абсолютным.
- **`chattiness`:** `isChattiness`, иначе `Pick Quiet, Normal or Chatty.`
- **Флажки** (`eventsEnabled`, `autoFullscreen`, `toolsEnabled`, `autostart`): `boolean`, иначе `Must be on or off.`
- **Списки** (`ignoreApps`, `ignoreTitleWords`, `games`, `ignoreFullscreenApps`):
  - массив строк → `cleanList`;
  - не больше 100 элементов по ≤ 100 символов, иначе `Up to 100 lines of up to 100 characters.`
- **`longSessionHours`:** `isLongSessionHours`, иначе `From 0.5 to 12 hours.`
- **`searchUrl`:** `safeUrl` даёт адрес, иначе `Must be an http(s) address.`
- **`extraApps`:**
  - объект; имена после `trim` от 1 до 40 символов (это заодно чинит мелочь этапа 6 «ключ не обрезается»);
  - пути проходят `isExtraAppPath`;
  - иначе `Each line: Name = C:\full\path\app.exe (or .lnk).`

`loadSettings` переходит на те же функции правил, и его поведение не меняется (все прежние тесты зелёные).

- [ ] **Step 1: Тесты**

```ts
// settings-file.test.ts
it('withSettings writes several fields at once and keeps everything else', () => {
  // raw с неизвестным ключом "x", секцией ollama и BOM → изменения userName (верхний уровень) и events.chattiness;
  // результат: x и ollama на месте, BOM нет, 2 пробела + '\n'
});
it('withSettings refuses a file it cannot safely rewrite', () => { /* битый JSON, массив, секция events = 5 → null */ });
// settings-patch.test.ts
it('accepts a valid patch and normalizes it', () => { /* списки чистятся, vrmPath внутри корня → относительный */ });
it('rejects each bad field with its message', () => { /* таблица: поле, плохое значение, текст ошибки */ });
it('drops unknown keys and rejects a non-object', () => { /* ... */ });
it('trims extra app names', () => { /* {' Steam ': 'C:\\S\\steam.exe'} → {Steam: ...} */ });
it('formOf mirrors the live settings', () => { /* ... */ });
```

- [ ] **Step 2: FAIL**, **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: validate and save several settings at once`

---

### Task 3: Служба настроек: применение на лету

**Files:**
- Create: `src/main/settings/settings-service.ts`
- Modify: `src/main/overlay/vrm-file.ts` (проверка заголовка без чтения всего файла)
- Test: `src/main/settings/settings-service.test.ts`, `src/main/overlay/vrm-file.test.ts`

**Interfaces:**
- Consumes: Task 2 (`validatePatch`, `formOf`, `FIELD_PATHS`, `RESTART_FIELDS`, `SettingChange`).
- Produces:
  ```ts
  // vrm-file.ts
  export function checkVrmFile(fullPath: string): string | null; // читает только первые 4 байта; null = это glTF/VRM
  // settings-service.ts
  export interface SettingsServiceDeps {
    settings: Settings;                       // живой объект: меняется на месте
    root: string;
    save(changes: SettingChange[]): void;     // saveSettings(settingsPath, …)
    checkVrm(fullPath: string): string | null;
    autostart: { get(): boolean; set(on: boolean): void };
    apply: { chattiness(c: Chattiness): void; vrmChanged(): void };
    log(l: string): void;
  }
  export class SettingsService {
    constructor(deps: SettingsServiceDeps);
    form(): SettingsForm;
    save(input: unknown): SaveResult;
  }
  ```

Правила `save`:
1. `validatePatch`. Ошибки → `{ ok: false, errors }`; ничего не пишется и не меняется.
2. Изменённые поля — те, что отличаются от `form()` по значению (массивы и объекты сравниваются по содержимому). Ничего не изменилось → `{ ok: true, restartNeeded: false }` без записи файла.
3. Все изменённые поля файла пишутся одним `save(changes)`. Если он бросил → `{ ok: false, errors: {}, message: "Couldn't write config/settings.json: <msg>. Nothing was changed." }`, и живые настройки не меняются.
4. Живой объект меняется на месте: секции `settings.events` / `settings.quiet` / `settings.tools` остаются теми же объектами, меняются их свойства. Те, кто их держит, видят новое.
5. Побочные действия:
   - изменилась `chattiness` → `apply.chattiness(c)`;
   - изменился `vrmPath` → `apply.vrmChanged()`;
   - изменился `autostart` → `autostart.set(on)` последним. Если он бросил, остальное уже сохранено → `{ ok: true, …, warning: "Saved, but Windows didn't accept the autostart change: <msg>" }`.
6. `restartNeeded` = среди изменённых есть поле из `RESTART_FIELDS`.
7. Лог: `[settings] saved: <имена полей через запятую>`, без значений.

- [ ] **Step 1: Тесты**

```ts
it('an unchanged form writes nothing', () => { /* save(form()) → save не вызван, ok */ });
it('saves only changed fields in one write and updates the live object in place', () => {
  // userName + ignoreApps → save вызван 1 раз с 2 изменениями; settings.events — тот же объект с новым ignoreApps
});
it('a field from RESTART_FIELDS asks for a restart', () => { /* searchUrl → restartNeeded true; userName → false */ });
it('invalid input changes nothing', () => { /* ... */ });
it('a failed write keeps the live settings', () => { /* save бросает EBUSY → ok:false, message; settings.userName прежний */ });
it('chattiness and vrmPath changes are applied', () => { /* apply.chattiness, apply.vrmChanged */ });
it('a non-VRM file is refused and the old model stays', () => { /* checkVrm → 'Not a VRM file.' → errors.vrmPath, vrmChanged не вызван */ });
it('autostart is set last and its failure is a warning', () => { /* ... */ });
// vrm-file.test.ts
it('checkVrmFile accepts glTF and refuses other files and missing paths', () => { /* ... */ });
```

- [ ] **Step 2: FAIL**, **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: settings service applies changes live`

---

### Task 4: Очистка памяти

**Files:**
- Modify: `src/main/memory/memory-store.ts`, `src/main/memory/memory-keeper.ts`, `src/main/brain/conversation.ts`
- Test: их `*.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // MemoryStore
  clearConversation(): void;           // DELETE из messages и summaries в одной транзакции
  clearFacts(): void;
  counts(): { messages: number; facts: number };
  // MemoryKeeper
  clearConversation(): void;           // store.clearConversation() и сброс сводки в полёте
  // Conversation
  clearHistory(): void;                // cancel() и пустая история
  ```

Правила:
- **Сводка в полёте.** `MemoryKeeper` держит счётчик эпох. Сводка, начатая до `clearConversation()`, по завершении не пишется: эпоха сменилась.
- **`Conversation.clearHistory()` во время `send()`.** Идущий ход отменяется, и `onExchange` для него не вызывается.
- **Хранилище только в памяти** (`persistent: false`) поддерживает те же методы.

- [ ] **Step 1: Тесты**

```ts
it('clearConversation deletes messages and summaries, keeps facts and reminders', () => { /* ... */ });
it('clearFacts deletes facts only; counts reflect both', () => { /* ... */ });
it('a summary that finishes after the clear is dropped', async () => { /* chat отвечает после clearConversation → recentSummaries пусто */ });
it('clearHistory cancels the running turn and records nothing', async () => { /* onExchange не вызван, history = [] */ });
```

- [ ] **Step 2: FAIL**, **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `feat: clear conversation history and facts`

---

### Task 5: Автозапуск и свежая сборка при запуске

**Files:**
- Create: `src/main/launch/login-item.ts`, `src/main/launch/build-check.ts`
- Test: `src/main/launch/login-item.test.ts`, `src/main/launch/build-check.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // login-item.ts
  export const LOGIN_ITEM_NAME = 'Mochi';
  export function loginItemSettings(execPath: string, appPath: string, openAtLogin: boolean): Electron.Settings;
  // { openAtLogin, path: execPath, args: [appPath], name: LOGIN_ITEM_NAME }
  export function createAutostart(app: Pick<Electron.App, 'getLoginItemSettings' | 'setLoginItemSettings'>, execPath: string, appPath: string):
    { get(): boolean; set(on: boolean): void };
  // build-check.ts
  export const REBUILT_FLAG = '--mochi-rebuilt';
  export const BUILD_TIMEOUT_MS = 180_000;
  export const BUILD_OUTPUTS: readonly string[]; // out/main/index.js, out/preload/index.js, out/preload/settings.js, out/renderer/index.html, out/renderer/settings.html
  export const BUILD_SOURCES: readonly string[]; // src, electron.vite.config.ts, package.json
  export interface StatFs { mtime(path: string): number | null; list(dir: string): string[] | null } // list: имена в папке, null — не папка
  export function newestMtime(root: string, entries: readonly string[], fs: StatFs): number; // рекурсивно, *.test.ts пропускаются
  export function isBuildStale(newestSource: number, outputs: (number | null)[]): boolean; // любой null или min(outputs) < newestSource
  export async function ensureFreshBuild(deps: {
    root: string; dev: boolean; rebuilt: boolean; fs: StatFs;
    build(): Promise<boolean>; relaunch(): void; log(l: string): void;
  }): Promise<'fresh' | 'skipped' | 'relaunching' | 'failed'>;
  ```

Правила `ensureFreshBuild`:
- **`dev`** (`ELECTRON_RENDERER_URL` задан) → `'skipped'`: electron-vite собирает сам.
- **`rebuilt`** (в `process.argv` есть `REBUILT_FLAG`) → `'skipped'`. Если сборка всё ещё устарела — лог `[launch] build still looks stale after a rebuild` и никакой второй пересборки (защита от цикла).
- **Свежая** → `'fresh'`.
- **Устаревшая** → лог `[launch] build is older than the sources, rebuilding`, затем `build()`:
  - `true` → `relaunch()` → `'relaunching'`;
  - `false` → `'failed'`: приложение работает на старой сборке. После первого `rendererReady` уведомление `NOTICE_OLD_BUILD` = `{ emotion: 'annoyed', text: "I couldn't update myself, so I'm running an old version. Run the setup again, dummy." }` (добавить в `notices.ts`).
- **`build()` в `index.ts`:**
  - `spawn('npm.cmd', ['run', 'build'], { cwd: root, shell: true, windowsHide: true })`;
  - строки вывода — в лог с префиксом `[build] `;
  - таймаут `BUILD_TIMEOUT_MS` → убить процесс, `false`.
- **`relaunch()` в `index.ts`:** `app.relaunch({ args: [...process.argv.slice(1).filter(a => a !== REBUILT_FLAG), REBUILT_FLAG] }); app.exit(0)`. Окон ещё нет, закрывать нечего.
- **Порядок в `index.ts`:** замок одного экземпляра → `teeConsole` → `ensureFreshBuild` → только при `'fresh' | 'skipped' | 'failed'` всё остальное.

- [ ] **Step 1: Тесты**

```ts
it('loginItemSettings passes the app folder as one argument', () => {
  expect(loginItemSettings('C:\\e\\electron.exe', 'C:\\claude works\\neko', true))
    .toEqual({ openAtLogin: true, path: 'C:\\e\\electron.exe', args: ['C:\\claude works\\neko'], name: 'Mochi' });
});
it('createAutostart reads and writes through the app', () => { /* fake app */ });
it('newestMtime walks folders and skips tests', () => { /* ... */ });
it('isBuildStale: missing output, older output, fresh', () => { /* ... */ });
it('a stale build is rebuilt once and relaunched', async () => { /* build true → relaunch 1 раз, 'relaunching' */ });
it('a failed build keeps the old one running', async () => { /* 'failed', relaunch не вызван */ });
it('never rebuilds twice in a row', async () => { /* rebuilt + всё ещё устарело → 'skipped', build не вызван, лог */ });
it('dev mode is skipped', async () => { /* ... */ });
```

- [ ] **Step 2: FAIL**, **Step 3: Реализовать**
- [ ] **Step 4: Живая проверка автозапуска на «чистом» Electron.**
  - Скрипт во временной папке вызывает `app.setLoginItemSettings` с настройками из `loginItemSettings(process.execPath, 'C:\\claude works\\neko-check', true)`, но с `name: 'MochiAutostartCheck'`.
  - Затем читает значение: `reg query HKCU\Software\Microsoft\Windows\CurrentVersion\Run /v MochiAutostartCheck`.
  - Записать в отчёт, как Electron закавычил путь с пробелом и что вернул `getLoginItemSettings` (`openAtLogin`, `executableWillLaunchAtLogin`, `launchItems`).
  - По этому выбрать, чем читать состояние в `createAutostart.get()`, и закрепить тестом.
  - В конце вызвать `setLoginItemSettings` с `openAtLogin: false` для того же имени и убедиться, что значение исчезло.
- [ ] **Step 5: PASS + 4 проверки, коммит** `feat: autostart and a fresh build at launch`

---

### Task 6: Окно настроек: main и мост

**Files:**
- Create: `src/main/settings/settings-ipc.ts`, `src/main/settings/settings-window.ts`, `src/main/settings/running-apps.ts`, `src/preload/settings.ts`
- Modify: `src/shared/ipc.ts`, `electron.vite.config.ts` (вход preload `settings`)
- Test: `src/main/settings/settings-ipc.test.ts`, `src/main/settings/running-apps.test.ts`

**Interfaces:**
- Consumes: `SettingsService` (Task 3), типы Task 2.
- Produces:
  ```ts
  // ipc.ts — новые каналы
  settingsGet: 'settings:get', settingsSave: 'settings:save', settingsPickVrm: 'settings:pick-vrm',
  settingsOpenCharacter: 'settings:open-character', settingsClearMemory: 'settings:clear-memory',
  settingsChangeHotkey: 'settings:change-hotkey', settingsRestart: 'settings:restart',
  settingsRunningApps: 'settings:running-apps'
  // running-apps.ts
  export function runningAppChoices(windowApps: readonly string[], selfExe: string): string[];
  // без повторов (без учёта регистра), без selfExe и ApplicationFrameHost.exe, по алфавиту без учёта регистра
  // settings-ipc.ts
  export interface SettingsIpcDeps {
    view(): SettingsView;
    save(input: unknown): SaveResult;
    pickVrm(): Promise<string | null>;
    openCharacter(): void;
    clearMemory(kind: 'conversation' | 'facts'): Promise<boolean>; // false — пользователь отказался
    changeHotkey(): void;
    restart(): void;
    runningApps(): string[];
  }
  export interface IpcLike {
    handle(ch: string, fn: (e: { sender: unknown }, ...a: unknown[]) => unknown): void;
    on(ch: string, fn: (e: { sender: unknown }, ...a: unknown[]) => void): void;
  }
  export function registerSettingsIpc(ipc: IpcLike, sender: () => unknown | null, deps: SettingsIpcDeps): void;
  // settings-window.ts
  export function createSettingsWindow(opts: { preload: string; devUrl?: string; file: string; icon?: Electron.NativeImage }):
    { open(): void; current(): Electron.BrowserWindow | null };
  // preload/settings.ts → window.nekoSettings
  export interface NekoSettingsApi {
    get(): Promise<SettingsView>; save(p: SettingsPatch): Promise<SaveResult>; pickVrm(): Promise<string | null>;
    openCharacter(): void; clearMemory(kind: 'conversation' | 'facts'): Promise<MemoryCounts | null>;
    changeHotkey(): void; restart(): void; runningApps(): Promise<string[]>;
  }
  ```

Правила:
- **Отправитель.**
  - Каждый обработчик сравнивает `e.sender` с `sender()` (это `webContents` открытого окна настроек или `null`).
  - Чужой `handle` → `Promise.reject(new Error('not allowed'))`; чужой `on` → молча игнор.
- **`clearMemory`.** `kind` не из двух значений → отказ. Иначе `deps.clearMemory(kind)` → `true` → `view().memory`, `false` → `null`.
- **`runningApps`** отдаёт только имена `.exe`: заголовки окон из пробы не выходят (`windowApps()` их и так не отдаёт). `ApplicationFrameHost.exe` убран: под этим именем прячутся все программы из Microsoft Store, и его добавление глушило бы их все.
- **Окно** (`settings-window.ts`, тонкая обвязка без тестов):
  - 560×720, `minWidth: 480`, `title: 'Mochi Settings'`, `autoHideMenuBar: true`, `backgroundColor: '#faf7fb'`, `show: false` → `ready-to-show`;
  - `contextIsolation`, `sandbox`, без `nodeIntegration`; `will-navigate` запрещён, `setWindowOpenHandler` → `deny`;
  - повторный `open()` разворачивает и фокусирует то же окно;
  - страница: `devUrl + '/settings.html'` в режиме разработки, иначе `file` (`out/renderer/settings.html`).

- [ ] **Step 1: Тесты** (`settings-ipc.test.ts`, с поддельными `ipc` и отправителем)

```ts
it('answers its own window', async () => { /* get → view(); save передаёт данные как есть */ });
it('refuses any other sender and changes nothing', async () => { /* save из чужого sender → reject, deps.save не вызван */ });
it('refuses when no settings window is open', async () => { /* sender() = null */ });
it('clearMemory checks the kind and returns new counts or null', async () => { /* ... */ });
it('runningApps answers only its own window', async () => { /* свой → список; чужой → reject */ });
// running-apps.test.ts
it('lists each app once, without Mochi and the Store host, sorted', () => {
  expect(runningAppChoices(['zen.exe', 'Code.exe', 'electron.exe', 'ZEN.exe', 'ApplicationFrameHost.exe', 'code.exe'], 'electron.exe'))
    .toEqual(['Code.exe', 'zen.exe']);
});
```

- [ ] **Step 2: FAIL**, **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки** (в `out/preload/` появился `settings.js`), **коммит** `feat: settings window bridge`

---

### Task 7: Страница настроек

**Files:**
- Create: `src/renderer/settings.html`, `src/renderer/src/settings/main.ts`, `src/renderer/src/settings/form-text.ts`
- Modify: `electron.vite.config.ts` (вход renderer `settings`), `src/renderer/src/env.d.ts` (`window.nekoSettings`)
- Test: `src/renderer/src/settings/form-text.test.ts`

**Interfaces:**
- Consumes: `NekoSettingsApi` (Task 6), типы Task 2.
- Produces:
  ```ts
  // form-text.ts (чистые функции)
  export function linesToList(text: string): string[];        // по \r?\n, trim, без пустых
  export function listToLines(list: readonly string[]): string;
  export function parseExtraApps(text: string): { apps: Record<string, string>; badLines: number[] }; // "Name = C:\path\app.exe"; номера строк с 1
  export function extraAppsToLines(apps: Record<string, string>): string;
  export function diffForm(before: SettingsForm, after: SettingsForm): SettingsPatch; // только изменённые поля
  export function addLine(text: string, line: string): string; // дописывает строку в конец, если её ещё нет (без учёта регистра)
  ```

Страница (разметка свободная, порядок и тексты — эти):

```
Mochi
  What she calls you      [__________]
  Chattiness              ( ) Quiet  ( ) Normal  ( ) Chatty
  [x] Comment on what I do
  Model (VRM)             models/mochi.vrm          [Browse…]
  Character               [Open character file]
Voice input
  Push-to-talk key        `                         [Change…]
Privacy: she ignores these
  Apps (one .exe per line)              [textarea]
                                        [Add a running app… ▾]
  Window title words (one per line)     [textarea]
Quiet mode
  [x] Hide when an app is fullscreen
  Games (one .exe per line)             [textarea]
                                        [Add a running app… ▾]
  Fullscreen apps that don't count      [textarea]
                                        [Add a running app… ▾]
Tools (apply after restart)
  [x] Let her open apps, sites and control music
  Search address          [https://www.google.com/search?q=]
  Extra apps (Name = C:\path\app.exe)   [textarea]
  Long-session nudge after [2] hours
Memory
  37 messages and 0 facts saved.  [Forget conversations] [Forget facts]
Startup
  [ ] Start with Windows
                                                        [Save]
  Saved. Some changes apply after restart. [Restart now]
```

Правила:
- **Загрузка.** `get()` заполняет форму; исходная форма запоминается.
- **Save.**
  - Отправляет `diffForm(исходная, текущая)`. Строки `Extra apps` с ошибкой разбора не отправляются: у поля пишется `Line N: use Name = C:\full\path\app.exe`.
  - Ответ `ok` → строка состояния `Saved.` (с `restartNeeded`: `Saved. Some changes apply after restart.` и кнопка **Restart now**, только если `canRestart`; иначе `Saved. Restart Mochi to apply the rest.`). `warning` показывается под ней. Исходная форма := текущая.
  - Ошибки → текст у каждого поля (`.error` рядом с полем), `message` — в строке состояния. Форма не сбрасывается.
- **Browse…** → `pickVrm()`; путь (если выбран) кладётся в поле, сохраняется по Save.
- **Change…** → `changeHotkey()`; подпись под кнопкой: `Press the new key while Mochi is focused.`
- **Forget …** → `clearMemory(kind)`; ответ не `null` → обновить строку счётчиков.
- **Add a running app…** — `<select>` под каждым из трёх списков программ.
  - Первый пункт `Add a running app…` (пустое значение).
  - Список заполняется из `runningApps()` при загрузке и заново при каждом фокусе на `<select>`. Имена, которые уже есть в этом списке, не показываются. Пусто → один неактивный пункт `(no apps with windows)`.
  - Выбор → `addLine` в свой textarea, `<select>` возвращается на первый пункт. Сохраняется, как всё остальное, по **Save**.
- **`memory.persistent === false`** → к строке счётчиков добавить `(memory is not saved to disk)`.
- **Стиль.** Светлый, как облачко: фон `#faf7fb`, акцент `#c58ad6`, шрифт `14px sans-serif`, секции с заголовками. CSP та же, что у `index.html`.

- [ ] **Step 1: Тесты** (`form-text.test.ts`)

```ts
it('lines and lists round-trip', () => { /* '  a\r\n\nb ' → ['a','b'] → 'a\nb' */ });
it('parses extra apps and reports bad lines', () => {
  expect(parseExtraApps('Steam = C:\\S\\steam.exe\nbroken\n = C:\\x.exe'))
    .toEqual({ apps: { Steam: 'C:\\S\\steam.exe' }, badLines: [2, 3] });
});
it('diffForm keeps only changed fields, comparing lists by value', () => { /* ... */ });
it('addLine appends once', () => {
  expect(addLine('a.exe', 'b.exe')).toBe('a.exe\nb.exe');
  expect(addLine('a.exe\nB.exe\n', 'b.exe')).toBe('a.exe\nB.exe\n');
  expect(addLine('', 'b.exe')).toBe('b.exe');
});
```

- [ ] **Step 2: FAIL**, **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки** (в `out/renderer/` есть `settings.html`), **коммит** `feat: settings page`

---

### Task 8: Сторож зависшего хода

**Files:**
- Modify: `src/main/brain/turns.ts`
- Test: `src/main/brain/turns.test.ts`

**Interfaces:**
- Produces: `export const TURN_STALL_MS = 120_000;`

Правила:
- Сейчас таймер `FIRST_REPLY_TIMEOUT_MS` ждёт только первое событие. Теперь каждое следующее `iterator.next()` тоже соревнуется с таймером `TURN_STALL_MS`, который начинается заново после каждого события.
- **Сработал:** `conversation.cancel()`, `iterator.return()`, затем `fail('the reply stalled', SLOW_BRAIN)`. Для хода по событию — только лог. `busy` освобождается, речь заканчивается один раз.
- Отменённый ход (`signal.aborted`) ничего не показывает.

- [ ] **Step 1: Тесты** (с подменённым `setTimer`)

```ts
it('a reply that stops in the middle ends with an error after 120 s and frees busy', async () => { /* ... */ });
it('a slow but steady reply is never cut', async () => { /* событие каждые 60 с в течение 5 мин → без ошибки */ });
it('an event turn that stalls only logs', async () => { /* нет события error */ });
```

- [ ] **Step 2: FAIL**, **Step 3: Реализовать**
- [ ] **Step 4: PASS + 4 проверки, коммит** `fix: a stalled reply no longer keeps her busy`

---

### Task 9: `setup.ps1`, иконка и ярлык

**Files:**
- Create: `src/main/icon-file.ts`, `scripts/make-icon.ts`, `resources/mochi.ico` (результат скрипта), `scripts/setup.ps1`, `Установить Mochi.cmd`
- Test: `src/main/icon-file.test.ts`

**Interfaces:**
- Consumes: `trayIconBitmap(size)` (BGRA, `src/main/tray-icon.ts`).
- Produces:
  ```ts
  // icon-file.ts
  export const ICON_SIZES = [16, 24, 32, 48, 64, 128] as const;
  export function encodeIco(images: { size: number; bgra: Buffer }[]): Buffer; // 32-битные BMP-записи
  ```

**ICO.**
- Заголовок: `0, 1, count`. Записи по 16 байт: ширина/высота (256 пишется как 0), `planes 1`, `bpp 32`, размер, смещение.
- Данные записи:
  - `BITMAPINFOHEADER` (40 байт, `biHeight = 2*size`, `biBitCount 32`);
  - строки BGRA снизу вверх;
  - маска AND из нулей, строки выровнены до 4 байт.
- `scripts/make-icon.ts` пишет `resources/mochi.ico` из `trayIconBitmap` для всех `ICON_SIZES`. Запуск: `npx.cmd tsx scripts/make-icon.ts`.

**`scripts/setup.ps1`**
- Параметры и стиль:
  - `param([switch]$Yes, [switch]$DryRun)`; только ASCII;
  - тот же стиль, что в `scripts/setup-voice.ps1`: `Confirm-Step`, `Invoke-Native`, `Update-SessionPath`;
  - каждый шаг печатает `OK: …`, `Skip (exists): …` или `Would …` (в `-DryRun`). В `-DryRun` ничего не ставится, не скачивается и не пишется.
- **Шаги по порядку:**
  1. **Node.js ≥ 22.** `node --version`. Нет или старше → подтверждение `Install Node.js LTS via winget (~30 MB)` → `winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements`.
  2. **npm-пакеты.** `node_modules\.package-lock.json` есть и не старше `package-lock.json` → пропуск. Иначе подтверждение `Install npm packages (~500 MB)` → `npm.cmd install`.
  3. **Ollama.** `Get-Command ollama` или `$env:LOCALAPPDATA\Programs\Ollama\ollama.exe`. Нет → подтверждение `Install Ollama via winget (~1 GB)` → `winget install --id Ollama.Ollama -e …`.
  4. **Языковая модель.**
     - Имя берётся из `config\settings.json` → `ollama.model`. Файл читается байтами, BOM снимается, затем `ConvertFrom-Json`.
     - Пустое имя → предупреждение `ollama.model is empty in config\settings.json` и пропуск.
     - Сервер не отвечает на `http://127.0.0.1:11434/api/tags` → запустить `ollama serve` скрыто и ждать до 30 с.
     - Модели нет в `ollama list` → подтверждение `Download model <name> (several GB)` → `ollama pull <name>`.
  5. **Голос.**
     - В `-DryRun` только проверка: есть ли `helper\.venv\Scripts\python.exe` и папки Whisper (`resources\whisper\models--Systran--faster-whisper-small|medium`).
     - Иначе вызвать `scripts\setup-voice.ps1` (с `-Yes`, если задан). Его ненулевой код — предупреждение `Voice setup skipped or failed: Mochi will only read and type.` и дальше.
  6. **Модель VRM.**
     - Файл из `vrmPath` (относительно корня) есть → OK.
     - Иначе, если `vrmPath` = `resources/models/sample.vrm`: подтверждение `Download the sample VRM model (~<размер> MB)` → скачать `VRM1_Constraint_Twist_Sample.vrm` из репозитория `pixiv/three-vrm`. Исполнитель находит точный рабочий URL (GET без сохранения или HEAD) и записывает его и размер в отчёт. Скачивание идёт через `.part` с проверкой «больше 1 МБ», как в `Get-RemoteFile`.
     - Иначе → предупреждение `VRM file not found: <path>. Pick one in Mochi's settings.`
  7. **BOM.** `config\settings.json` начинается с `EF BB BF` → переписать байты без первых трёх (`Would remove the BOM` в `-DryRun`).
  8. **Сборка.** `npm.cmd run build`.
  9. **Ярлык.**
     - Подтверждение `Create the desktop shortcut "Mochi"` (`Update …`, если он есть) → `WScript.Shell.CreateShortcut("<Desktop>\Mochi.lnk")`, где рабочий стол — `[Environment]::GetFolderPath('Desktop')`.
     - Поля ярлыка: `TargetPath` = `<root>\node_modules\electron\dist\electron.exe`, `Arguments` = `"<root>"` (в кавычках), `WorkingDirectory` = `<root>`, `IconLocation` = `<root>\resources\mochi.ico,0`, `Description` = `Mochi`.
     - В `-DryRun` печатаются точные `TargetPath` и `Arguments`.
  10. **Итог.** `Done. Start Mochi with the "Mochi" shortcut on your desktop.`
- Любая ошибка → `Setup failed: <message>` и код 1.

**`Установить Mochi.cmd`** (только ASCII внутри):
```bat
@echo off
title Mochi setup
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup.ps1" %*
pause
```

- [ ] **Step 1: Тест** (`icon-file.test.ts`)

```ts
it('encodes a valid ICO', () => {
  // 2 картинки 16 и 32 → байты 0..5 = 00 00 01 00 02 00; запись 1: ширина 16, bpp 32, смещение 6+2*16;
  // BITMAPINFOHEADER: biSize 40, biHeight 32; первый пиксель данных = левый нижний пиксель картинки
});
```

- [ ] **Step 2: FAIL**, **Step 3: Реализовать `encodeIco` и `make-icon.ts`, сгенерировать `resources/mochi.ico`**
- [ ] **Step 4: Написать `setup.ps1` и `Установить Mochi.cmd`**
- [ ] **Step 5: Проверки скрипта.**
  - Нет не-ASCII: `grep -nP '[^\x00-\x7F]' scripts/setup.ps1 "Установить Mochi.cmd"` пусто.
  - Разбор без ошибок: `[System.Management.Automation.Language.Parser]::ParseFile(...)` даёт 0 ошибок.
  - `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\setup.ps1 -DryRun` на этой машине: код 0; Node, npm-пакеты, Ollama, модель, голос и VRM — `OK`/`Skip`; сборка и ярлык — `Would …` с правильными путями в кавычках.
  - `git status` чистый, кроме своих файлов: на рабочем столе и в проекте ничего не появилось.
- [ ] **Step 6: PASS + 4 проверки, коммит** `feat: setup script, app icon and desktop shortcut`

---

### Task 10: Проводка, меню, заметки

**Files:**
- Modify: `src/main/index.ts`, `src/main/app-menu.ts`, `src/shared/notices.ts`, `docs/plans/2026-12-11-stage-3-4-notes.md`
- Test: `src/main/app-menu.test.ts`

**Interfaces:**
- Consumes: всё выше.
- Produces:
  - `MenuActions.openSettings(): void`;
  - `NOTICE_ALREADY_HERE: Notice` = `{ emotion: 'annoyed', text: "I'm already here, dummy." }`.

Проводка в `index.ts`:
- **Порядок старта:** замок → `teeConsole` → `ensureFreshBuild` (Task 5) → остальное.
- **Меню.**
  - В общем меню трея и правого клика перед разделителем с **Quit** — пункт **Settings…**.
  - Смена болтливости из меню теперь пишет и `settings.events.chattiness`, чтобы окно и меню не расходились.
- **`QuietMode`** получает живой `settings.quiet`, а не копию `{ autoFullscreen }`.
- **`SettingsService`:**
  - `save` — это `saveSettings(settingsPath, …)`, `checkVrm` — `checkVrmFile`, `autostart` — `createAutostart(app, process.execPath, app.getAppPath())`;
  - `apply.chattiness` делает то же, что пункт меню (без повторной записи файла);
  - `apply.vrmChanged` → `win.webContents.reload()`.
- **Окно настроек** — `createSettingsWindow` (иконка: `nativeImage.createFromBitmap(trayIconBitmap(32), { width: 32, height: 32 })`) + `registerSettingsIpc`:
  - `view()`: форма, текущая клавиша `capture?.current ?? null`, `{ ...store.counts(), persistent: store.persistent }`, `canRestart: !dev`;
  - `pickVrm`: `dialog.showOpenDialog(окно, { properties: ['openFile'], filters: [{ name: 'VRM model', extensions: ['vrm'] }] })`;
  - `openCharacter`: `shell.openPath(<root>\config\character.md)`;
  - `changeHotkey`: то же, что пункт меню; без голоса (`voice.enabled: false`) ничего не делает;
  - `runningApps`: `runningAppChoices(probe?.windowApps() ?? [], basename(process.execPath))`;
  - `restart`: `app.relaunch({ args: process.argv.slice(1).filter(a => a !== REBUILT_FLAG) }); app.quit()` — именно `quit`, чтобы сработали `will-quit` (закрыть базу, остановить помощника).
- **`clearMemory(kind)`.**
  - Сначала `dialog.showMessageBox(окно, { type: 'warning', buttons: ['Forget', 'Cancel'], defaultId: 1, cancelId: 1, … })`:
    - разговоры: `Forget all your conversations with Mochi?`, `detail`: `She won't remember what you talked about. Facts about you stay. This can't be undone.`;
    - факты: `Forget everything Mochi knows about you?`, `detail`: `All <N> facts will be deleted. This can't be undone.`
  - После «Forget»:
    - разговоры: `runner.interrupt()`, `conversation.clearHistory()`, `keeper.clearConversation()`;
    - факты: `store.clearFacts()`.
  - Лог: `[memory] conversation cleared` / `[memory] facts cleared`.
- **`second-instance`** → `quietMode.showForNotice(Date.now())` и `NOTICE_ALREADY_HERE`.

Заметки (`docs/plans/2026-12-11-stage-3-4-notes.md`):
- пункты «Заметок для плана 4/5», которые закрыл этот план, пометить «(сделано в плане 5)»;
- добавить раздел «Заметки для следующих планов» с тем, что перечислено в «Не в этом плане», и с тем, что всплыло по ходу.

- [ ] **Step 1: Тест** (`app-menu.test.ts`)

```ts
it('has Settings… right before the Quit separator, in both states', () => { /* голос вкл/выкл */ });
```

- [ ] **Step 2: FAIL**, **Step 3: Реализовать проводку и заметки**
- [ ] **Step 4: PASS + 4 проверки.** Плюс: в `out/` есть все файлы из `BUILD_OUTPUTS`; `ensureFreshBuild` на свежей сборке даёт `'fresh'` (скрипт через `npx.cmd tsx`, без Electron).
- [ ] **Step 5: Коммит** `feat: settings window, menu and launch wiring`

---

## Ручная проверка с пользователем (после финального ревью)

1. **Установка.** Закрыть Mochi. Запустить «Установить Mochi.cmd»: все шаги дают `OK`/`Skip`, спрашивается только ярлык. На рабочем столе появляется «Mochi» с кошачьей иконкой.
2. **Запуск ярлыком.** Двойной щелчок: Mochi появляется, чёрного окна нет. Повторный двойной щелчок: «I'm already here, dummy.»
3. **Settings… из трея и из правого клика.** Окно открывается; повторный выбор не плодит второе окно.
4. **Имя.** Поменять «What she calls you» → Save → спросить «как меня зовут?»
5. **Болтливость.** Сменить в окне — меню показывает то же; сменить в меню — окно после переоткрытия показывает то же.
6. **Характер.** Open character file → дописать фразу в характер → сохранить → следующая реплика с ней. Сломать файл (убрать `name:`) → уведомление; вернуть как было.
7. **Игнор-лист.** Открыть, например, Telegram. В настройках у списка Apps выбрать его в **Add a running app…** → Save. Переключиться на Telegram: Mochi его не комментирует. Убрать строку → Save.
8. **Модель.** Browse… → выбрать другой `.vrm`-файл → Save → она перезагружается (тот же файл считается неизменённым и не перезагружает модель). Выбрать не-VRM файл → ошибка у поля.
9. **Память.** Forget conversations → Cancel ничего не меняет, Forget → она не помнит последнюю тему. Счётчик обновился.
10. **Перезапуск.** Search address → другой поисковик → Save → Restart now → после перезапуска «найди котиков» открывает его. Вернуть Google.
11. **Автозапуск.** Start with Windows → выйти из Windows и войти → Mochi стартует сама. Выключить.
12. **Лог.** `%APPDATA%\neko-companion\logs\mochi.log` есть, в нём нет сказанных слов.
