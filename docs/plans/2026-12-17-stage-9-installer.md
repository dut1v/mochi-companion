# Neko Companion: этап 9 («Установщик для всех»). План реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** любой человек скачивает со страницы GitHub один файл `Mochi-Setup-<версия>.exe`, проходит обычный мастер установки, а окно первой настройки само докачивает Ollama, модель и голосовой модуль.

**Architecture:**
- **Сборка.** electron-builder собирает установщик NSIS только для текущего пользователя. Внутри: программа, заводские настройки, модель внешности и исходники голосового модуля.
- **Где что лежит.** Все пути считает `src/main/app-paths.ts`:
  - программа: папка установки, только чтение;
  - пользовательские файлы (настройки, характер, память): `%APPDATA%\neko-companion`;
  - тяжёлые скачанные части: `%LOCALAPPDATA%\Mochi`.
- **Окно первой настройки** живёт в `src/main/setup/`:
  - проверка компьютера (`hardware.ts`);
  - расчёт «что качать» (`setup-plan.ts`);
  - загрузчик с докачкой (`download.ts`);
  - установка частей (`parts.ts`);
  - порядок шагов и запись настроек (`setup-service.ts`);
  - окно (`setup-window.ts`, preload `setup.ts`, страница `setup.html`).
- **Копия разработчика** (`npm.cmd run dev`, ярлык «Mochi», `setup.ps1`) продолжает работать и делит с установленной Mochi пользовательские файлы.

**Tech Stack:** Electron 45.7, electron-vite, TypeScript, vitest, `node:http`/`node:https`. Новая зависимость одна: electron-builder (devDependency). Ollama ставится её официальным установщиком, голосовой модуль — через `uv` от Astral, модели Whisper — с Hugging Face.

**Spec:** `docs/2026-12-17-installer-design.md` (утверждён пользователем). Основа: `docs/2026-12-11-design.md`.

**Место:** ветка `stage-9` от `main` (fd77149), дизайн уже на ней (29bdad9). Работа идёт в самом репозитории, без worktree.

## Решения этого плана (принял Claude, пользователь может поправить)

- **Ярлык на рабочем столе создаётся всегда**, без галочки: стандартный мастер electron-builder её не умеет. Удаление убирает ярлык.
- **Части ставятся по порядку:** Ollama → модель → голосовой модуль → Whisper small → Whisper medium. Ошибка останавливает следующие шаги. «Начать» ещё раз продолжает с первого неготового.
- **Когда пишутся настройки:**
  - `ollama.model` — сразу после скачивания модели;
  - `voice.enabled` и `voice.whisperModel` — после голосовых шагов;
  - если голос не выбран, `voice.enabled = false` пишется в конце.
- **После установки голоса нужен перезапуск.** Модуль подхватывается только при старте, поэтому окно в конце показывает кнопку «Перезапустить Mochi».
- **Размеры в окне — оценки** (константы `SIZES`). Точный размер модели берётся из констант моделей.
- **Модули Python.** Исходники голосового модуля лежат в установленной программе (`resources/helper`), окружение Python — в `%LOCALAPPDATA%\Mochi\voice`.
- **Звуки в установщик не входят.** По умолчанию Mochi молчит, а свои звуки у пользователя лежат локально и могут быть чужими по лицензии. Установщик кладёт только пустые папки звуков и их `README.md`.
- **Одинаковые относительные пути в обоих режимах.** Относительные пути (`vrmPath`, звуки, голосовой модуль) считаются от «корня содержимого»: в копии разработчика это папка проекта, в установленной программе — `process.resourcesPath`. Сборка кладёт файлы под `resources` по тем же относительным путям. Поэтому `models/mochi.vrm` работает в обоих режимах.

## Global Constraints

- **Окружение.**
  - Корень `C:\Users\dut1v\Documents\claude works\neko-companion` (в пути есть пробел), ветка `stage-9`.
  - Windows 11, PowerShell 5.1: `&&` нет, звать `npm.cmd` / `npx.cmd`; в каждом вызове PowerShell обновлять PATH из Machine+User.
- **Файлы.**
  - Не-ASCII писать только инструментами Write/Edit, UTF-8 без BOM.
  - В рабочей копии `config/settings.json` изменён пользователем (там его имя). Не коммитить, не откатывать, не трогать. `git add` только своих файлов, по путям.
  - `src/main/brain/ollama.ts`, `ollama.test.ts` и `src/main/index.ts` содержат незакоммиченную правку `startOllamaServe`. Пользователь отдал её в этот план («Забери в план»): Task 1 её проверяет и коммитит. До Task 1 эти файлы не коммитить.
  - `models/mochi.vrm` — только читать.
- **Коммиты.**
  - Автор — локальная идентичность «Neko Companion Dev» `<neko-dev@localhost>`, её не менять.
  - Сообщение заканчивается пустой строкой и `Co-Authored-By:` с моделью, которая писала.
  - Почту пользователя никуда не писать.
- **Проверки в конце каждой задачи** — все зелёные:
  - `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:helper`;
  - в `out/main/index.js` остаётся `require("koffi")`;
  - `out/preload/index.js`, `out/preload/settings.js` и (с Task 10) `out/preload/setup.js` подключают только `"electron"`.
- **Не запускать.**
  - Приложение Mochi не запускать: им пользуется пользователь, живую проверку делает он.
  - Собранный установщик и `dist/win-unpacked/Mochi.exe` не запускать на этом компьютере: они ставят программу в профиль пользователя.
  - `setup.ps1` — только с `-DryRun`. `Установить Mochi.cmd` не запускать. Рабочий стол не трогать.
  - `%APPDATA%\neko-companion\memory.sqlite` не открывать.
- **Папка данных** остаётся `%APPDATA%\neko-companion` (`USER_DATA_DIR_NAME`) и в копии разработчика, и в установленной программе: там память пользователя.
- **Без администратора.** Всё ставится для текущего пользователя.
- **Загрузки.**
  - Наш загрузчик ходит только по `https:` на хосты из `ALLOWED_HOSTS`. Адрес никогда не берётся из настроек или ответа модели.
  - PyPI, Hugging Face и сборки Python ходят сами (`uv`, `huggingface_hub`, Ollama), каждый к своему официальному адресу.
- **Тексты.** Окно первой настройки и мастер установки — на русском или английском, по языку системы. Остальная Mochi остаётся на английском.
- **Лог.** Только id частей, размеры, коды и короткие ошибки. Никогда пути профиля с именем пользователя в тексте для людей, никогда текст реплик.
- **Время, сеть, процессы и файловая система** в новых модулях подменяемые (`deps`), как в планах 3–8.

## Review Focus

1. **Интернет оборвался на середине загрузки нескольких гигабайт.** Загрузка продолжается с того же места, а недокачанный файл никогда не считается готовым (Task 7: тесты докачки и прерывания).
2. **Установленная программа не читает и не копирует `config/settings.json` проекта** (личные данные) и не пишет в папку программы (Task 2: тест «packaged не смотрит на проект»; Task 12: проверка содержимого `app.asar`).
3. **У пользователя этого компьютера сохраняются память и настройки** при переходе на новые пути. Папка данных не меняется, перенос из `config/` проекта бывает только в копии разработчика, один раз и без перезаписи (Task 2).
4. **Слабый или непонятный компьютер:**
   - нет `nvidia-smi`;
   - `nvidia-smi` падает;
   - мало памяти видеокарты или оперативной памяти;
   - мало места на диске.

   Модель выбирается заранее правильно, предупреждения показываются, «Начать» блокируется только из-за диска (Task 6).
5. **Ollama уже стоит или модель уже скачана** — шаг пропускается, ничего не ставится заново. Ollama стоит, но не запущена — она запускается по полному пути (Task 1, Task 9).

---

### Task 1: Ollama запускается скрыто и по полному пути

Правка пользователя `startOllamaServe` (рабочая копия) становится нашей: её надо проверить, дополнить и закоммитить.

**Files:**
- Modify: `src/main/brain/ollama.ts`, `src/main/brain/ollama.test.ts`, `src/main/index.ts` (только `startOllamaInBackground` и импорт)

**Interfaces:**
- Produces:
  - `findOllamaExe(env: NodeJS.ProcessEnv, exists: (p: string) => boolean): string | null` — `%LOCALAPPDATA%\Programs\Ollama\ollama.exe`, если файл есть, иначе `null`;
  - `startOllamaServe(spawnFn, log?, exe?: string | null): void` — с `exe` команда `start "" /b "<exe>" serve`, без него как сейчас: `where /q ollama && start "" /b ollama serve`.

- [ ] **Step 1: Прочитать правку.** `git diff -- src/main/brain/ollama.ts src/main/brain/ollama.test.ts src/main/index.ts`. Её тесты должны проходить: `npx.cmd vitest run src/main/brain/ollama.test.ts`.
- [ ] **Step 2: Тесты (дописать в `ollama.test.ts`)**

```ts
it('findOllamaExe finds the per-user install', () => {
  const env = { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' };
  const want = 'C:\\Users\\u\\AppData\\Local\\Programs\\Ollama\\ollama.exe';
  expect(findOllamaExe(env, (p) => p === want)).toBe(want);
  expect(findOllamaExe(env, () => false)).toBeNull();
  expect(findOllamaExe({}, () => true)).toBeNull(); // no LOCALAPPDATA
});
it('startOllamaServe with a full path quotes it and skips the PATH lookup', () => {
  // spawnFn receives: start "" /b "C:\Program Files\x\ollama.exe" serve
  // the command contains no "where", options stay { shell: true, windowsHide: true, stdio: 'ignore' }
});
it('startOllamaServe without a path keeps the PATH form', () => {
  // command === 'where /q ollama && start "" /b ollama serve'
});
```

- [ ] **Step 3: Убедиться, что новые тесты падают**, затем реализовать. В `index.ts`: `startServe: () => startOllamaServe(spawn, undefined, findOllamaExe(process.env, existsSync))`.
- [ ] **Step 4: Проверки конца задачи.**
- [ ] **Step 5: Коммит** (три файла, по путям): `feat: start Ollama hidden, by full path when known`.

---

### Task 2: Пути программы и пользовательские файлы

**Files:**
- Create:
  - `src/main/app-paths.ts`, `src/main/app-paths.test.ts`;
  - `src/main/user-config.ts`, `src/main/user-config.test.ts`;
  - `config/settings.default.json`.

**Interfaces:**
- Produces:

```ts
export const USER_DATA_DIR_NAME = 'neko-companion';
export const DOWNLOADS_DIR_NAME = 'Mochi';
export interface AppPaths {
  packaged: boolean;
  appRoot: string;        // app.getAppPath(): inside app.asar when packaged
  contentRoot: string;    // packaged: resourcesPath; dev: appRoot. Relative vrmPath, resources/sounds, helper/ resolve here
  userData: string;       // <appData>\neko-companion
  configDir: string;      // <userData>\config
  settingsFile: string;   // <configDir>\settings.json
  characterFile: string;  // <configDir>\character.md
  eventLinesFile: string; // <appRoot>\config\event-lines.json (read-only)
  downloadsDir: string;   // <localAppData>\Mochi
}
export function resolveAppPaths(o: { packaged: boolean; appPath: string; resourcesPath: string; appData: string; localAppData: string }): AppPaths;

export interface ConfigFs { exists(p: string): boolean; read(p: string): string; write(p: string, text: string): void; mkdir(p: string): void }
export type Seeded = 'existing' | 'migrated' | 'factory';
export function ensureUserConfig(paths: AppPaths, fs: ConfigFs): { settings: Seeded; character: Seeded };
```

**Правила `ensureUserConfig`:**
- Файл, который уже есть в `configDir`, не трогается (`existing`).
- Нет файла и `!packaged`, а в `<appRoot>\config\` есть `settings.json` / `character.md` — копия оттуда (`migrated`).
- Иначе — заводской файл: `<appRoot>\config\settings.default.json` → `settings.json`, `<appRoot>\config\character.md` → `character.md` (`factory`).
- Копирование — это `read` + `write`, а не `copyFile`: источник может лежать внутри `app.asar`.

**`config/settings.default.json`** — полный файл настроек:
- `vrmPath: "models/mochi.vrm"`;
- `userName: ""`;
- `ollama.model: "ornith-1.5:9b"`;
- `voice.mode: "silent"`, `voice.whisperModel: "small"`;
- `events.chattiness: "normal"`;
- `quiet.ignoreFullscreenApps: []`;
- остальное — как `DEFAULT_SETTINGS`.

- [ ] **Step 1: Тесты**

```ts
// app-paths.test.ts
it('dev: content root is the project, data in neko-companion', () => {
  const p = resolveAppPaths({ packaged: false, appPath: 'C:\\proj', resourcesPath: 'C:\\e\\resources', appData: 'C:\\A', localAppData: 'C:\\L' });
  expect(p.contentRoot).toBe('C:\\proj');
  expect(p.userData).toBe('C:\\A\\neko-companion');
  expect(p.settingsFile).toBe('C:\\A\\neko-companion\\config\\settings.json');
  expect(p.eventLinesFile).toBe('C:\\proj\\config\\event-lines.json');
  expect(p.downloadsDir).toBe('C:\\L\\Mochi');
});
it('packaged: content root is resourcesPath, same data folder', () => {
  // appPath 'C:\\M\\resources\\app.asar', resourcesPath 'C:\\M\\resources'
  // contentRoot === 'C:\\M\\resources'; userData === 'C:\\A\\neko-companion'
});

// user-config.test.ts (fake ConfigFs over a Map)
it('packaged never reads the project config, even when it exists', () => {
  // the fake fs has <appRoot>\config\settings.json with userName "dev" AND settings.default.json
  // result.settings === 'factory'; the written settings.json equals settings.default.json text
});
it('dev migrates the project settings and character once', () => {
  // result { settings: 'migrated', character: 'migrated' }; texts copied byte for byte
});
it('never overwrites existing user files', () => {
  // configDir already has both files → { settings: 'existing', character: 'existing' }, no write calls
});
it('creates the config folder before writing', () => { /* mkdir(configDir) called before the first write */ });
it('the factory settings are clean', () => {
  const s = loadSettings('config/settings.default.json');
  expect(s.userName).toBe('');
  expect(s.events.chattiness).toBe('normal');
  expect(s.quiet.ignoreFullscreenApps).toEqual([]);
  expect(s.vrmPath).toBe('models/mochi.vrm');
  expect(s.ollama.model).toBe('ornith-1.5:9b');
  expect(s.voice.whisperModel).toBe('small');
  expect(s.voice.mode).toBe('silent');
});
```

- [ ] **Step 2: Тесты падают** (`npx.cmd vitest run src/main/app-paths.test.ts src/main/user-config.test.ts`).
- [ ] **Step 3: Реализовать** оба модуля и файл. Пути склеиваются через `path.win32.join`, чтобы тесты были одинаковы на любой машине.
- [ ] **Step 4: Проверки конца задачи.**
- [ ] **Step 5: Коммит:** `feat: user files live in the data folder, factory settings for new users`.

---

### Task 3: Main берёт пути из одного места

**Files:**
- Modify:
  - `src/main/index.ts`;
  - `scripts/setup.ps1`;
  - `src/main/overlay/overlay-window.ts`;
  - `src/main/launch/login-item.ts` (+ тест);
  - `src/main/settings/settings-service.ts` (только если `root` назван иначе).

**Interfaces:**
- Consumes: `resolveAppPaths`, `ensureUserConfig`, `USER_DATA_DIR_NAME` (Task 2).
- Produces:
  - `OverlayOptions.contentRoot: string`;
  - `loginItemSettings(execPath, appPath: string | null, openAtLogin)`: при `null` `args: []`;
  - `createAutostart(app, execPath, appPath: string | null)`.

**Правила проводки в `index.ts`:**
- **Самой первой строкой исполнения**, до `requestSingleInstanceLock`: `app.setPath('userData', join(app.getPath('appData'), USER_DATA_DIR_NAME))`. Иначе с `productName` «Mochi» данные уехали бы в `%APPDATA%\Mochi`, а блокировка одного экземпляра у двух копий разошлась бы.
- `paths = resolveAppPaths({ packaged: app.isPackaged, appPath: app.getAppPath(), resourcesPath: process.resourcesPath, appData: app.getPath('appData'), localAppData: process.env.LOCALAPPDATA ?? join(app.getPath('home'), 'AppData', 'Local') })`.
- **В начале `whenReady`**, до `loadSettings`: `ensureUserConfig(paths, realConfigFs)`. Результат пишется в лог одной строкой, например `[config] settings: migrated, character: existing`.
- **Замены путей:**
  - `join(root, 'config', 'settings.json')` → `paths.settingsFile`;
  - характер → `paths.characterFile`, включая кнопку «Open character»;
  - `event-lines` → `paths.eventLinesFile`;
  - звуки → `join(paths.contentRoot, 'resources', 'sounds')`;
  - `root` для `SettingsService` → `paths.contentRoot`;
  - `getVrm` в `overlay-window.ts` → `readVrmFile(opts.contentRoot, …)`.
- **Пересборка при запуске:** `ensureFreshBuild({ …, dev: dev || app.isPackaged, … })`, с комментарием: установленная программа никогда себя не пересобирает.
- **Автозапуск:** `createAutostart(app, process.execPath, app.isPackaged ? null : app.getAppPath())`.
- **`scripts/setup.ps1`:** проверки настроек (`ollama.model`, BOM) смотрят в `%APPDATA%\neko-companion\config\settings.json`, если он есть, иначе в файл проекта. Проверить только с `-DryRun`.
- **Голосовой модуль** пока стартует по-старому, от `paths.appRoot`. Его новый поиск — в Task 4.

- [ ] **Step 1: Тест `login-item.test.ts`:** `loginItemSettings('C:\\M\\Mochi.exe', null, true)` → `{ openAtLogin: true, path: 'C:\\M\\Mochi.exe', args: [], name: 'Mochi' }`. Старый тест с `appPath` остаётся.
- [ ] **Step 2: Тест падает**, реализовать, провести пути. Поиск по `index.ts`: `grep -n "'config'" src/main/index.ts` ничего не находит.
- [ ] **Step 3: Проверки конца задачи.**
- [ ] **Step 4: Коммит:** `refactor: main reads every path from app-paths`.

---

### Task 4: Голосовой модуль ищется в скачанном, пакеты NVIDIA отдельно

**Files:**
- Modify:
  - `src/main/voice/helper-process.ts` (+ `helper-process.test.ts`);
  - `src/main/index.ts` (запуск модуля);
  - `helper/requirements.txt`;
  - `scripts/setup-voice.ps1` (одна строка `pip install`).
- Create:
  - `helper/requirements-cuda.txt`;
  - `helper/requirements-dev.txt`;
  - `src/main/voice/requirements.test.ts`.

**Interfaces:**
- Consumes: `AppPaths` (Task 2).
- Produces:

```ts
export interface HelperLocation { python: string; cwd: string; whisperDir: string; kokoroDir: string }
export function findHelper(paths: AppPaths, exists: (p: string) => boolean): HelperLocation | null;
export function buildHelperCommand(voice: VoiceSettings, loc: HelperLocation): HelperCommand;
export function startHelper(voice: VoiceSettings, loc: HelperLocation, client: HelperClient): HelperHandle;
```

**Правила `findHelper`:**
- `python`:
  - сначала `<downloadsDir>\voice\Scripts\python.exe`;
  - только при `!packaged` — `<appRoot>\helper\.venv\Scripts\python.exe`;
  - иначе `null` (модуля нет).
- `cwd` = `<contentRoot>\helper`.
- `whisperDir`:
  - `<downloadsDir>\whisper`, если там есть папка `models--Systran--faster-whisper-small` или `-medium`;
  - иначе при `!packaged` — `<appRoot>\resources\whisper`;
  - иначе `<downloadsDir>\whisper` (модуль сам скажет, что Whisper нет).
- `kokoroDir` = `<contentRoot>\resources\voice`.

**Файлы зависимостей:**
- `requirements.txt` — `fastapi`, `uvicorn`, `kokoro-onnx`, `faster-whisper`, `av`, `numpy` с нынешними границами версий;
- `requirements-cuda.txt` — `nvidia-cublas-cu12>=12.4` и `nvidia-cudnn-cu12==9.*`;
- `requirements-dev.txt` — `-r requirements.txt`, `-r requirements-cuda.txt`, `pytest>=8`, `httpx>=0.27`;
- `setup-voice.ps1` ставит `requirements-dev.txt`.

**В `index.ts`:**
- `const loc = findHelper(paths, existsSync)`;
- без `loc` модуль не стартует. В логе `[voice] voice helper is not installed (Setup… installs it)`, горячая клавиша показывает существующее `NOTICE_NO_EARS`.

- [ ] **Step 1: Тесты**

```ts
it('downloaded env wins over the dev venv', () => { /* both exist → python under downloadsDir\\voice */ });
it('packaged never uses the project venv', () => { /* packaged, only appRoot\\helper\\.venv exists → null */ });
it('dev falls back to helper\\.venv and resources\\whisper', () => { /* … */ });
it('whisper dir: downloaded models win', () => { /* downloadsDir\\whisper\\models--Systran--faster-whisper-small exists → that dir */ });
it('buildHelperCommand uses the location', () => {
  // command === loc.python, cwd === loc.cwd, args contain '--whisper-dir', loc.whisperDir
});
// requirements.test.ts
it('base requirements have no NVIDIA packages and no test tools', () => {
  // lines of helper/requirements.txt: none matches /nvidia|pytest|httpx/
});
it('cuda requirements are exactly the two NVIDIA packages', () => { /* names: nvidia-cublas-cu12, nvidia-cudnn-cu12 */ });
it('dev requirements include both files and the test tools', () => { /* -r requirements.txt, -r requirements-cuda.txt, pytest, httpx */ });
```

- [ ] **Step 2: Тесты падают**, реализовать. Старые тесты `buildHelperCommand` переписать под `HelperLocation`.
- [ ] **Step 3: Проверки конца задачи.** `npm.cmd run test:helper` проходит на существующем `helper/.venv`: пакеты там уже стоят, переустанавливать не нужно.
- [ ] **Step 4: Коммит:** `feat: voice helper found in downloads, NVIDIA packages optional`.

---

### Task 5: Выбор модели поменьше (живая проверка)

**Files:**
- Create:
  - `src/main/setup/chat-models.ts`, `src/main/setup/chat-models.test.ts`;
  - `docs/plans/2026-12-17-stage-9-model-pick.md`.
- Modify: `scripts/tool-check.ts` — необязательный аргумент `--model <tag>`; без него модель берётся из настроек, как сейчас.

**Interfaces:**
- Produces:

```ts
export interface ChatModel { name: string; sizeBytes: number }
export const BIG_CHAT_MODEL: ChatModel = { name: 'ornith-1.5:9b', sizeBytes: 6_600_000_000 };
export const SMALL_CHAT_MODEL: ChatModel; // chosen in this task
```

Разрешение пользователя на скачивание моделей любого размера есть.

- [ ] **Step 1: Кандидаты.**
  - На `https://ollama.com/search?c=tools` выбрать 3–4 модели размером 3–4B с возможностью `tools`.
  - `ollama pull` каждой.
  - Записать, какие модели уже стояли до начала (`ollama list`).
- [ ] **Step 2: Сравнение.**
  - `npx.cmd tsx scripts/compare-models.ts ornith-1.5:9b <кандидаты…>`, вывод сохранить через `COMPARE_OUT`.
  - Для каждого кандидата `npx.cmd tsx scripts/tool-check.ts --model <tag> --runs 3`.
  - Критерии, в порядке важности:
    1. `tool-check` проходит (не меньше 90% и без ложных вызовов);
    2. ответы начинаются с тега эмоции в 5 из 5;
    3. в английских ответах нет кириллицы;
    4. держится характер (цундере, коротко, иногда «nya»);
    5. время первого токена.
- [ ] **Step 3: Записать итог** в `docs/plans/2026-12-17-stage-9-model-pick.md`: таблица кандидатов по критериям и выбранная модель. Лог `compare-models` не копировать: в нём ответы модели.
- [ ] **Step 4: Тест и константы.** Тест: имена моделей разные, `BIG_CHAT_MODEL.name === 'ornith-1.5:9b'`, размеры больше 0. `SMALL_CHAT_MODEL` — выбранная модель и её размер из `ollama list`.
- [ ] **Step 5: Убрать за собой.** `ollama rm` всех скачанных в этой задаче моделей. Модели, которые стояли до начала, остаются.
- [ ] **Step 6: Проверки конца задачи, коммит:** `feat: a smaller chat model for weak PCs`.

---

### Task 6: Проверка компьютера и расчёт «что качать»

**Files:**
- Create:
  - `src/main/setup/hardware.ts`, `hardware.test.ts`;
  - `src/main/setup/setup-plan.ts`, `setup-plan.test.ts`.

**Interfaces:**
- Consumes: `BIG_CHAT_MODEL`, `SMALL_CHAT_MODEL` (Task 5).
- Produces:

```ts
// hardware.ts
export type Gpu = { kind: 'nvidia'; name: string; vramMiB: number } | { kind: 'none' } | { kind: 'unknown' };
export interface Hardware { gpu: Gpu; ramMiB: number; freeDiskBytes: number | null }
export const NVIDIA_QUERY_ARGS = ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'];
export function parseGpuQuery(stdout: string): Gpu; // several lines → the card with the most memory; nothing parsable → unknown
export async function probeHardware(deps: {
  nvidiaSmi(args: string[]): Promise<{ found: boolean; stdout: string | null }>; // found=false: no nvidia-smi (ENOENT)
  totalMemBytes(): number; freeDisk(dir: string): number | null; downloadsDir: string;
}): Promise<Hardware>;

// setup-plan.ts
export type PartId = 'ollama' | 'model' | 'voice' | 'whisper-small' | 'whisper-medium';
export interface Installed { ollamaExe: string | null; models: string[]; voiceEnv: boolean; whisper: ('small' | 'medium')[] }
export interface Choice { chatModel: 'big' | 'small'; voice: boolean }
export type Warning = 'no-nvidia' | 'small-gpu' | 'gpu-unknown' | 'low-ram';
export interface PlanItem { id: PartId; sizeBytes: number; present: boolean; model?: string }
export interface SetupPlan {
  items: PlanItem[]; totalBytes: number; neededBytes: number; blocked: boolean;
  warnings: Warning[]; whisperModel: 'small' | 'medium'; nvidiaPackages: boolean;
}
export const SIZES = { ollama: 1_200_000_000, voiceBase: 700_000_000, voiceCuda: 2_000_000_000, whisperSmall: 500_000_000, whisperMedium: 1_550_000_000 };
export const MIN_VRAM_MIB_BIG = 6144;
export const LOW_RAM_MIB = 8192;
export const DISK_MARGIN_BYTES = 2 * 1024 ** 3;
export function recommendChoice(hw: Hardware): Choice;
export function planSetup(hw: Hardware, installed: Installed, choice: Choice): SetupPlan;
export function hasModel(models: string[], name: string): boolean; // exact tag; 'x' also matches 'x:latest'
```

**Правила (из дизайна 8.6–8.7):**
- **`recommendChoice`:** `small`, если NVIDIA меньше 6144 MiB, или `gpu.kind === 'none'`, или RAM меньше 8192 MiB. Иначе `big` (в том числе при `unknown`). `voice: true`.
- **Предупреждения:** `none` → `no-nvidia`; NVIDIA меньше 6144 → `small-gpu`; `unknown` → `gpu-unknown`; RAM меньше 8192 → `low-ram`. Предупреждения зависят от компьютера, а не от выбора.
- **Whisper и пакеты:** `whisperModel` = `medium` только при NVIDIA от 6144, иначе `small`. `nvidiaPackages` = `gpu.kind === 'nvidia'`.
- **Список частей:**
  - `ollama` (present = `ollamaExe !== null`);
  - `model` (имя выбранной модели, present = `hasModel`);
  - при `choice.voice`:
    - `voice` (размер `voiceBase` плюс `voiceCuda` при `nvidiaPackages`, present = `voiceEnv`);
    - `whisper-small` — всегда, с голосом;
    - `whisper-medium` — при `whisperModel === 'medium'`.
- **Размер и блокировка:** `totalBytes` — сумма не-present частей; `neededBytes = totalBytes + DISK_MARGIN_BYTES`. `blocked = freeDiskBytes !== null && freeDiskBytes < neededBytes`.

- [ ] **Step 1: Тесты**

```ts
// hardware.test.ts
expect(parseGpuQuery('NVIDIA GeForce RTX 3060, 12288\r\n')).toEqual({ kind: 'nvidia', name: 'NVIDIA GeForce RTX 3060', vramMiB: 12288 });
expect(parseGpuQuery('A, 4096\nB, 8192\n')).toEqual({ kind: 'nvidia', name: 'B', vramMiB: 8192 });
expect(parseGpuQuery('garbage')).toEqual({ kind: 'unknown' });
it('no nvidia-smi → none; nvidia-smi that fails → unknown', async () => { /* found:false → none; found:true, stdout:null → unknown */ });
it('ram and disk', async () => { /* totalMemBytes 16 GiB → ramMiB 16384; freeDisk called with downloadsDir */ });

// setup-plan.test.ts (hw(gpu, ramMiB, free) helper)
it('strong NVIDIA: big model, medium whisper, CUDA packages, no warnings', () => { /* 12288 MiB, 16384 RAM */ });
it('NVIDIA 4 GB: small model preselected, small-gpu warning, small whisper, CUDA packages', () => {});
it('no NVIDIA: small model, no-nvidia, no CUDA packages', () => {});
it('unknown GPU: big model stays, gpu-unknown warning', () => {});
it('6 GB RAM on a strong card: small model, low-ram', () => {});
it('present parts are free and listed as present', () => {
  // ollamaExe set, models ['ornith-1.5:9b'] → ollama and model present, totalBytes excludes them
});
it('voice off: no voice or whisper items', () => {});
it('blocked when free disk < total + 2 GiB, not blocked when unknown (null)', () => {});
expect(hasModel(['qwen:latest'], 'qwen')).toBe(true);
expect(hasModel(['ornith-1.5:9b'], 'ornith-1.5')).toBe(false);
```

- [ ] **Step 2: Тесты падают, реализовать.** В `probeHardware` настоящий `freeDisk` будет `fs.statfsSync(dir)` (`bavail * bsize`), а при ошибке `null`. Его подставляет проводка (Task 11), а модуль получает его через `deps`.
- [ ] **Step 3: Проверки конца задачи, коммит:** `feat: setup checks the PC and plans the downloads`.

---

### Task 7: Загрузчик с докачкой

**Files:**
- Create: `src/main/setup/download.ts`, `src/main/setup/download.test.ts`

**Interfaces:**
- Produces:

```ts
export const ALLOWED_HOSTS: readonly string[] = ['ollama.com', 'github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'];
export type DownloadErrorCode = 'host' | 'http' | 'checksum' | 'aborted' | 'network';
export class DownloadError extends Error { readonly code: DownloadErrorCode }
export async function downloadFile(o: {
  url: string; dest: string; sha256?: string;
  onProgress?(received: number, total: number | null): void;
  signal?: AbortSignal;
  allowHost?(url: URL): boolean; // default: protocol https: and hostname in ALLOWED_HOSTS
  maxRedirects?: number;          // default 5
}): Promise<void>;
```

**Правила:**
- **Временный файл.** Пишется `dest + '.part'`. Если он уже есть, запрос идёт с `Range: bytes=<размер>-`.
  - Ответ 206 — дописываем.
  - Ответ 200 — начинаем с нуля (`.part` обнуляется).
  - Ответ 416 — `.part` удаляется, и загрузка один раз начинается заново.
- **Проверки хоста.** `allowHost` проверяется до первого запроса и на каждом редиректе.
- **Готовый файл.** Только после полной загрузки и совпадения `sha256` (если он задан) `.part` переименовывается в `dest`.
- **Ошибки:**
  - несовпадение `sha256` удаляет `.part`;
  - прерывание (`signal`) и обрыв сети `.part` оставляют.
- **Без новых зависимостей:** `node:http` / `node:https`.

- [ ] **Step 1: Тесты** — локальный `http.createServer` на `127.0.0.1:0`, `allowHost: (u) => u.hostname === '127.0.0.1'`, данные — 200 000 случайных байт.
  1. Полная загрузка: содержимое совпадает, `.part` нет, последний `onProgress` равен `(200000, 200000)`.
  2. Докачка: `.part` с первыми 1000 байтами → сервер получил ровно один запрос с `Range: bytes=1000-` и ответил 206 → итог совпадает.
  3. Сервер игнорирует `Range` и отвечает 200 → итог совпадает (не склеен).
  4. Неверный `sha256` → `DownloadError` с кодом `checksum`, нет ни `dest`, ни `.part`.
  5. Прерывание после первого куска → код `aborted`, `.part` есть, и его размер больше 0 и меньше 200 000.
  6. Без `allowHost` (по умолчанию), `http://127.0.0.1` → код `host`, сервер не получил ни одного запроса.
  7. Редирект на неразрешённый хост → код `host`.
  8. Ответ 404 → код `http`.
  9. `.part` уже полный (сервер отвечает 416) → итог совпадает.
- [ ] **Step 2: Тесты падают, реализовать, тесты проходят.**
- [ ] **Step 3: Проверки конца задачи, коммит:** `feat: resumable downloads from allowed hosts`.

---

### Task 8: Установка частей

**Files:**
- Create: `src/main/setup/parts.ts`, `src/main/setup/parts.test.ts`

**Interfaces:**
- Consumes:
  - `downloadFile` (Task 7);
  - `findOllamaExe`, `startOllamaServe`, `pingOllama` (Task 1, `ollama.ts`);
  - `SIZES` (Task 6).
- Produces:

```ts
export const OLLAMA_SETUP_URL = 'https://ollama.com/download/OllamaSetup.exe';
export const UV_VERSION: string;   // the latest uv release at implementation time, e.g. '0.x.y'
export const UV_ZIP_URL: string;   // `https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/uv-x86_64-pc-windows-msvc.zip`
export const UV_ZIP_SHA256: string; // copied from that release's uv-x86_64-pc-windows-msvc.zip.sha256
export interface Progress { done: number | null; total: number | null; phase: string } // phase: a short English id like 'downloading', 'installing', 'packages'
export function ollamaInstallerArgs(): string[];                         // ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART']
export function uvEnv(downloadsDir: string): Record<string, string>;     // UV_PYTHON_INSTALL_DIR=<d>\python, UV_CACHE_DIR=<d>\uv-cache, UV_PYTHON_PREFERENCE=only-managed
export function uvVenvArgs(downloadsDir: string): string[];              // ['venv', '--python', '3.12', '<d>\\voice']
export function uvPipArgs(downloadsDir: string, helperDir: string, nvidia: boolean): string[];
// ['pip', 'install', '--python', '<d>\\voice\\Scripts\\python.exe', '-r', '<helperDir>\\requirements.txt', ...(nvidia ? ['-r', '<helperDir>\\requirements-cuda.txt'] : [])]
export function whisperDownloadCode(size: 'small' | 'medium', whisperDir: string): string;
// "from faster_whisper import download_model; download_model('<size>', cache_dir=r'<whisperDir>')"
export interface PartDeps {
  download: typeof downloadFile;
  run(cmd: string, args: string[], o?: { env?: Record<string, string>; cwd?: string; signal?: AbortSignal }): Promise<{ code: number; tail: string }>; // tail: last 20 lines of output, for the error text
  pull(model: string, onProgress: (completed: number | null, total: number | null) => void, signal: AbortSignal): Promise<void>;
  findOllamaExe(): string | null;
  startOllama(exe: string): void;
  ping(): Promise<boolean>;
  dirSize(dir: string): number;
  exists(p: string): boolean;
  remove(p: string): void;
  sleep(ms: number): Promise<void>;
}
export interface Parts {
  installOllama(p: (s: Progress) => void, signal: AbortSignal): Promise<void>;
  pullModel(name: string, p: (s: Progress) => void, signal: AbortSignal): Promise<void>;
  installVoice(nvidia: boolean, p: (s: Progress) => void, signal: AbortSignal): Promise<void>;
  downloadWhisper(size: 'small' | 'medium', p: (s: Progress) => void, signal: AbortSignal): Promise<void>;
}
export function createParts(deps: PartDeps, dirs: { downloadsDir: string; helperDir: string }): Parts;
```

**Правила:**
- **`installOllama`:**
  1. Скачивает `OllamaSetup.exe` в `<downloadsDir>\tmp\` и запускает его с `ollamaInstallerArgs()`. Код возврата не 0 → ошибка `Ollama setup failed (code N)`.
  2. До 120 с ждёт, пока `findOllamaExe()` найдёт файл. Нет → ошибка `Ollama did not appear after setup`.
  3. Вызывает `startOllama(exe)` и до 30 с ждёт `ping()`.
  4. Удаляет установщик.
- **`pullModel`** передаёт прогресс Ollama как есть. Докачку Ollama делает сама.
- **`installVoice`:**
  1. Качает `uv` по `UV_ZIP_URL` с `UV_ZIP_SHA256` и распаковывает: `run('tar.exe', ['-xf', zip, '-C', '<d>\\uv'])`.
  2. Запускает `uv venv`, затем `uv pip install`, с `uvEnv`.
  3. При ненулевом коде возврата ошибка несёт `tail`.
- **`downloadWhisper`:**
  1. Запускает `<d>\voice\Scripts\python.exe -c <code>`.
  2. Прогресс — раз в секунду `dirSize(<whisperDir>\models--Systran--faster-whisper-<size>)` против `SIZES.whisperSmall` / `SIZES.whisperMedium`.
  3. `whisperDir` = `<d>\whisper`.

- [ ] **Step 1: Тесты** — фейковые `PartDeps` записывают вызовы.
  - Чистые построители: точные массивы и строки из блока выше. Путь с пробелом остаётся одним элементом массива.
  - `installOllama`: порядок `download(OLLAMA_SETUP_URL)` → `run(installer, ollamaInstallerArgs())` → `findOllamaExe` → `startOllama(exe)` → `ping` → `remove(installer)`.
  - Код 1 → ошибка с `code 1`. Exe так и не появился → ошибка `did not appear` (время ускоряется фейковым `sleep`).
  - `installVoice(false)` не передаёт `requirements-cuda.txt`, `installVoice(true)` передаёт.
  - `download` для `uv` вызывается с `sha256: UV_ZIP_SHA256`.
  - Ошибка `pip` содержит `tail`.
  - `downloadWhisper('small')` запускает Python из `<d>\voice` с `whisperDownloadCode('small', '<d>\\whisper')`.
- [ ] **Step 2: Тесты падают, реализовать, тесты проходят.**
- [ ] **Step 3: Проверить адреса вживую, ничего не устанавливая:**
  - `curl.exe -sIL https://ollama.com/download/OllamaSetup.exe` — последний хост из `ALLOWED_HOSTS`, статус 200;
  - то же для `UV_ZIP_URL`;
  - SHA256 скачанного во временную папку zip `uv` совпадает с `UV_ZIP_SHA256`. Временный zip потом удалить.
- [ ] **Step 4: Проверки конца задачи, коммит:** `feat: setup installs Ollama, the model, the voice helper and Whisper`.

---

### Task 9: Порядок шагов и запись настроек

**Files:**
- Create: `src/main/setup/setup-service.ts`, `src/main/setup/setup-service.test.ts`

**Interfaces:**
- Consumes:
  - `Hardware`, `Installed`, `Choice`, `SetupPlan`, `planSetup`, `recommendChoice`, `PartId` (Task 6);
  - `Parts`, `Progress` (Task 8);
  - `hasModel` (Task 6);
  - `SettingChange` (`src/main/settings-file.ts`);
  - `BIG_CHAT_MODEL`, `SMALL_CHAT_MODEL` (Task 5).
- Produces:

```ts
export type ItemStatus = 'present' | 'waiting' | 'running' | 'done' | 'failed';
export interface ItemState { id: PartId; status: ItemStatus; done: number | null; total: number | null; phase: string; error: string | null }
export interface SetupView { hardware: Hardware | null; plan: SetupPlan | null; choice: Choice; running: boolean; finished: boolean; items: ItemState[] }
export class SetupService {
  constructor(deps: {
    probe(): Promise<Hardware>; installed(): Promise<Installed>; parts: Parts;
    save(changes: SettingChange[]): void; onChange(v: SetupView): void; log(line: string): void;
  });
  check(): Promise<SetupView>;          // probe + installed; choice = recommendChoice on the first check only
  setChoice(c: Choice): SetupView;      // ignored while running
  start(): Promise<void>;               // no-op while running or when plan.blocked
  cancel(): void;                       // aborts the running part; its status becomes 'failed' with error 'cancelled'
  view(): SetupView;
}
export function needsSetup(i: Installed, s: { model: string; voiceEnabled: boolean }, helperFound: boolean): boolean;
// true when ollamaExe is null, or !hasModel(i.models, s.model), or (s.voiceEnabled && !helperFound)
```

**Правила `start`:**
- Шаги идут по порядку `items`, `present` и `done` пропускаются. При ошибке шаг становится `failed` с коротким текстом ошибки, остальные остаются `waiting`, `running = false`. Новый `start()` начинает с первого `failed`/`waiting`.
- **Запись настроек:**
  - после `model` — `[{ path: ['ollama', 'model'], value: <имя> }]`;
  - когда сделаны все голосовые части — `voice.enabled = true` и `voice.whisperModel = plan.whisperModel`;
  - если голос не выбран, в конце `voice.enabled = false`.
- **Конец:** `finished = true`, когда все части `present`/`done`.
- **Уведомления и лог:** каждое изменение вызывает `onChange`. В лог — строка на шаг: `[setup] model: done`, `[setup] voice: failed (packages)`.

- [ ] **Step 1: Тесты** (фейковые `parts`; `parts` записывают порядок)
  - Порядок `installOllama → pullModel(BIG) → installVoice(true) → downloadWhisper('small') → downloadWhisper('medium')` на сильном компьютере; `present` не вызываются.
  - Ошибка `installVoice` → `voice` `failed`, Whisper `waiting`, `ollama.model` уже записан, `voice.*` не записан; повторный `start()` не вызывает `installOllama` и `pullModel` второй раз.
  - Голос выключен → `voice.enabled = false` записан в конце, голосовые части не вызываются.
  - `start()` во время работы ничего не делает (один вызов `installOllama` при двух `start()`).
  - `blocked` → `start()` ничего не делает.
  - `cancel()` прерывает текущую часть (её `signal.aborted === true`), статус `failed`, ошибка `cancelled`.
  - Первая `check()` выбирает `recommendChoice`, вторая не сбрасывает выбор пользователя.
  - `needsSetup`: все случаи из сигнатуры плюс «всё есть» → `false`.
- [ ] **Step 2: Тесты падают, реализовать, тесты проходят.**
- [ ] **Step 3: Проверки конца задачи, коммит:** `feat: setup runs the parts in order and saves the choice`.

---

### Task 10: Окно первой настройки

**Files:**
- Create:
  - `src/main/setup/setup-window.ts` (как `settings-window.ts`);
  - `src/main/setup/setup-ipc.ts`, `setup-ipc.test.ts`;
  - `src/preload/setup.ts`;
  - `src/renderer/setup.html`;
  - `src/renderer/src/setup/setup-page.ts`;
  - `src/renderer/src/setup/setup-texts.ts`, `setup-texts.test.ts`;
  - `src/renderer/src/setup/setup-view-model.ts`, `setup-view-model.test.ts`.
- Modify: `src/shared/ipc.ts`, `electron.vite.config.ts` (входы `preload.setup` и `renderer.setup`).

**Interfaces:**
- Consumes: `SetupService`, `SetupView`, `Choice` (Task 9).
- Produces:
  - IPC: `IPC.setupView` (invoke → `SetupView`), `IPC.setupCheck` (invoke), `IPC.setupChoice` (invoke, `Choice`), `IPC.setupStart`, `IPC.setupCancel`, `IPC.setupRestart`, `IPC.setupOllamaSite` (send), `IPC.setupChanged` (main → окно);
  - `export const OLLAMA_SITE_URL = 'https://ollama.com/download'` — единственный адрес, который окно может открыть;
  - `registerSetupIpc(ipcMain, current: () => WebContents | null, actions: { view; check; setChoice; start; cancel; restart; canRestart(): boolean; openOllamaSite(): void })` — каждый обработчик проверяет `event.sender === current()`, а `openOllamaSite` в проводке — это `shell.openExternal(OLLAMA_SITE_URL)` без аргументов из окна;
  - `createSetupWindow(opts): { open(): void; current(): BrowserWindow | null }`;
  - preload выставляет `window.mochiSetup` с `view`, `check`, `setChoice`, `start`, `cancel`, `restart`, `onChange(cb)`;
  - `type Lang = 'ru' | 'en'`; `pickLang(locale: string): Lang` (`ru*` → `ru`, иначе `en`); `TEXTS: Record<Lang, Record<TextKey, string>>`;
  - `viewModel(v: SetupView, lang: Lang): { rows: Row[]; totalText: string; warnings: string[]; startEnabled: boolean; cancelVisible: boolean; restartVisible: boolean; blockedText: string | null }`.

**Вид окна:** как в разделе 7 дизайна, с тремя блоками:
1. «Ваш компьютер» — видеокарта, память, диск, с ✓ или ⚠;
2. «Будет скачано» — галочка голоса, переключатель модели «обычная / поменьше», строки частей с размером или «уже есть»;
3. кнопки «Позже», «Начать», а при работе «Остановить».

**Строки частей:**
- во время работы у каждой своя полоска и `12,3 / 66 ГБ`;
- ошибка показывается текстом и кнопкой «Повторить» (это тот же `start`);
- у ошибки Ollama ещё ссылка «Скачать Ollama вручную» (`openOllamaSite`): на случай, если Windows спросила разрешение и пользователь отказал;
- в конце — «Готово!» и «Перезапустить Mochi», если `canRestart`.

Окно 520×560, нельзя менять размер, свой значок, CSP `'self'`.

- [ ] **Step 1: Тесты**
  - **`setup-texts`:** ключи `ru` и `en` совпадают, пустых строк нет; `pickLang('ru-RU') === 'ru'`, `pickLang('en-US') === 'en'`, `pickLang('de') === 'en'`.
  - **`setup-view-model`:**
    - 6 600 000 000 байт → `6,6 ГБ` (`ru`) и `6.6 GB` (`en`);
    - `present` → «уже есть» / «already installed»;
    - `blocked` → `startEnabled === false`, `blockedText` называет, сколько освободить;
    - при `running` «Начать» выключена, «Остановить» видна;
    - каждое `Warning` даёт свою строку;
    - `finished` и `canRestart` дают кнопку перезапуска.
  - **`setup-ipc`:** чужой отправитель игнорируется, ни одно действие не вызывается; свой вызывает ровно одно действие.
- [ ] **Step 2: Тесты падают, реализовать.** Страница `setup-page.ts` только переводит `viewModel` в DOM и кнопки в вызовы `window.mochiSetup`, без логики.
- [ ] **Step 3: Проверки конца задачи**, включая `out/preload/setup.js` с одним `require("electron")` и `out/renderer/setup.html`.
- [ ] **Step 4: Коммит:** `feat: the first-setup window`.

---

### Task 11: Проводка: меню, открытие при нехватке, перезапуск

**Files:**
- Modify:
  - `src/main/index.ts`;
  - `src/main/app-menu.ts` (+ `app-menu.test.ts`).

**Interfaces:**
- Consumes:
  - всё из Tasks 2–10;
  - `listModels` — новый маленький вызов в `ollama.ts`: `listModels(host): Promise<string[]>`, при недоступной Ollama `[]`, плюс тест.
- Produces: `MenuActions.openSetup(): void`; пункт меню `Setup…` перед `Settings…`. Трей пользуется тем же меню.

**Правила:**
- **Сборка `SetupService` в `index.ts`:**
  - `probe` — `probeHardware` с реальными `nvidia-smi` (`execFile` с `NVIDIA_QUERY_ARGS`, ENOENT → `found: false`), `os.totalmem`, `statfsSync` на `paths.downloadsDir`;
  - `installed`:
    - `ollamaExe` — `findOllamaExe(process.env, existsSync)`;
    - `models` — `listModels(settings.ollama.host)`;
    - `voiceEnv` — `findHelper(paths, existsSync) !== null` (в копии разработчика сюда попадает и `helper/.venv`);
    - `whisper` — какие из папок `models--Systran--faster-whisper-small` / `-medium` есть в `findHelper(...)?.whisperDir`, а без модуля — в `<downloadsDir>\whisper`;
  - `parts` — `createParts` с реальными `downloadFile`, `run` (`spawn` с `windowsHide`), `pull` (клиент `ollama`, прогресс по потоку, `abort`), `startOllama` (`startOllamaServe(spawn, log, exe)`), `ping` (`pingOllama`);
  - `save` — `saveSettings(paths.settingsFile, …)` плюс те же значения в живой объект `settings`.
- **Автооткрытие.** После того как `startOllamaInBackground` закончил проверку, Mochi вычисляет `needsSetup(...)` (с `helperFound = findHelper(...) !== null`). Если `true`, окно открывается само, один раз за запуск. В копии разработчика на этом компьютере при всём установленном оно не открывается.
- **Перезапуск.** `restart` в установленной программе — `app.relaunch()` + `app.quit()`. В копии разработчика `canRestart` = `false`, и окно пишет «перезапустите npm run dev».
- **Закрытие во время загрузки** вызывает `setupService.cancel()`. Части продолжатся при следующем «Начать».

- [ ] **Step 1: Тесты.** `app-menu.test.ts`: есть пункт `Setup…`, его `click` вызывает `openSetup`, он стоит перед `Settings…`. `listModels`: имена из `/api/tags`, при ошибке `[]`.
- [ ] **Step 2: Тесты падают, реализовать.**
- [ ] **Step 3: Проверки конца задачи, коммит:** `feat: Setup… in the menu, opens itself when parts are missing`.

---

### Task 12: Сборка установщика

**Files:**
- Create:
  - `electron-builder.yml`;
  - `build/installer.nsh`;
  - `LICENSE`;
  - `scripts/check-release-files.ts`, `scripts/check-release-files.test.ts`.
- Modify: `package.json`, `.gitignore` (`dist/`).

**Interfaces:**
- Produces:
  - `npm.cmd run dist` → `dist/Mochi-Setup-<version>.exe`;
  - `checkReleaseFiles(root: string, fs: { exists(p: string): boolean; read(p: string): string }): string[]` — список проблем, пустой — можно собирать.

**`package.json`:**
- `"description": "A desktop catgirl companion that runs fully on your PC"`;
- `"author": "dut1v"`;
- `"license": "MIT"`;
- скрипт `"dist": "npm run build && tsx scripts/check-release-files.ts && electron-builder --win nsis"`;
- devDependency `electron-builder` (последняя версия; разрешение на скачивание есть).

**`electron-builder.yml`:**

```yaml
appId: com.nekocompanion.mochi
productName: Mochi
directories: { output: dist, buildResources: build }
files: ['out/**', 'package.json', 'config/settings.default.json', 'config/character.md', 'config/event-lines.json', '!config/settings.json']
asarUnpack: ['node_modules/koffi/**']
extraResources:
  - { from: helper/neko_helper, to: helper/neko_helper, filter: ['**/*', '!**/__pycache__/**'] }
  - { from: helper/requirements.txt, to: helper/requirements.txt }
  - { from: helper/requirements-cuda.txt, to: helper/requirements-cuda.txt }
  - { from: models/mochi.vrm, to: models/mochi.vrm }
  - { from: resources/sounds, to: resources/sounds, filter: ['README.md', '**/.gitkeep'] }
win: { target: nsis, icon: resources/mochi.ico }
nsis:
  oneClick: false
  perMachine: false
  allowToChangeInstallationDirectory: true
  createDesktopShortcut: always
  createStartMenuShortcut: true
  runAfterFinish: true
  multiLanguageInstaller: true
  installerLanguages: [en_US, ru_RU]
  license: LICENSE
  include: build/installer.nsh
  artifactName: Mochi-Setup-${version}.${ext}
```

Запущенную установленную Mochi (`Mochi.exe`) мастер electron-builder сам предлагает закрыть: это встроено, своего кода не нужно.

**`build/installer.nsh`:**
- `!macro customUnInstall` — при `${isUpdated}` ничего.
- Иначе `MessageBox MB_YESNO|MB_ICONQUESTION` с вопросом на английском и русском: «Delete Mochi's memory, settings and downloaded parts? / Удалить память, настройки и скачанные части Mochi?». По умолчанию «Нет» (`/SD IDNO`, `MB_DEFBUTTON2`).
- «Да» → `RMDir /r "$APPDATA\neko-companion"` и `RMDir /r "$LOCALAPPDATA\Mochi"`.
- В конце `MessageBox MB_OK`: «Ollama is a separate program: remove it in Windows Settings → Apps if you no longer need it.» плюс русский текст.

**`LICENSE`:** MIT, `Copyright (c) 2026 dut1v`.

**`checkReleaseFiles` — проблемы:**
- нет `models/mochi.vrm`;
- в `config/settings.default.json` `userName` не пустой;
- в `config/settings.default.json` `ignoreFullscreenApps` не пуст;
- нет `LICENSE`;
- нет `helper/requirements-cuda.txt`.

Скрипт печатает проблемы и выходит с кодом 1.

- [ ] **Step 1: Тест `check-release-files.test.ts`:** чистый набор → `[]`; каждая проблема отдельно → одна строка с понятным текстом (`models/mochi.vrm is missing: put your VRM model there before building`).
- [ ] **Step 2: Тест падает, реализовать, тест проходит.**
- [ ] **Step 3: Собрать и проверить, не запуская:** `npm.cmd run dist`. Затем:
  - есть `dist/Mochi-Setup-1.0.0.exe`, размер меньше 400 МБ;
  - `npx.cmd asar list dist/win-unpacked/resources/app.asar` содержит `\config\settings.default.json` и не содержит `\config\settings.json`, `\models\`, `\helper\`, `\src\`, `\docs\`;
  - есть `dist/win-unpacked/resources/app.asar.unpacked/node_modules/koffi`;
  - есть `dist/win-unpacked/resources/models/mochi.vrm` и `dist/win-unpacked/resources/helper/neko_helper/__main__.py`;
  - в `dist/win-unpacked/resources/helper` нет `__pycache__`;
  - в `dist/win-unpacked/resources/sounds` нет ни одного `.wav`, `.ogg`, `.mp3`.

  Сам установщик и `Mochi.exe` не запускать.
- [ ] **Step 4: Проверки конца задачи, коммит** (без `dist/`): `feat: build a per-user installer with electron-builder`.

---

### Task 13: Страница на GitHub и чек-лист релиза

**Files:**
- Create:
  - `README.md` (английский), `README.ru.md` (русский);
  - `THIRD_PARTY_NOTICES.md`;
  - `docs/release-checklist.md`;
  - `scripts/sandbox/mochi-test.wsb`.
- Modify: `docs/plans/2026-12-11-stage-3-4-notes.md` (заметки для следующих планов).

**README** (оба языка, одинаковые разделы):
1. Что это: локальная компаньонка-кошкодевочка с характером цундере; всё работает на компьютере, без облака; говорит по-английски.
2. Требования:
   - Windows 10/11 64-bit;
   - примерно 12 ГБ на диске;
   - рекомендуется видеокарта NVIDIA с 6 ГБ памяти и больше, а также 8 ГБ оперативной памяти;
   - на слабом компьютере работает с моделью поменьше.
3. Установка: скачать `Mochi-Setup-<версия>.exe` со страницы Releases. Если появится синее окно «Windows защитила ваш компьютер», нажать «Подробнее → Выполнить в любом случае» (установщик без подписи). Мастер, затем окно первой настройки.
4. Как пользоваться: `` ` `` — говорить, двойной клик — написать, правый клик — меню (Setup…, Settings…).
5. Приватность: всё локально, Mochi не шлёт разговоры в интернет. В интернет она ходит только за загрузками первой настройки и по вашим просьбам открыть сайт.
6. Удаление.
7. Сборка из исходников: `Установить Mochi.cmd` / `scripts\setup.ps1`, `npm.cmd run dev`, `npm.cmd run dist`.
8. Лицензии: код — MIT. Модель Mochi (`models/mochi.vrm`) — по условиям VRM внутри файла, автор dut1v. Ссылка на `THIRD_PARTY_NOTICES.md`.

Ссылок на конкретный репозиторий GitHub нет (дизайн 9.3).

**`THIRD_PARTY_NOTICES.md`:** по строке на каждый компонент — название, лицензия и ссылка на официальную страницу или репозиторий:
- Electron, three.js, @pixiv/three-vrm, koffi, ollama-js, gray-matter;
- Ollama, ornith-1.5 (страница библиотеки Ollama), модель поменьше из Task 5;
- faster-whisper, модели Whisper (Systran);
- uv, Python;
- FastAPI, uvicorn, kokoro-onnx, PyAV, NumPy;
- пакеты NVIDIA CUDA.

**`docs/release-checklist.md`:**
1. Перед релизом:
   - модель переэкспортирована из VRoid с нужными условиями (дизайн 9.1);
   - поднять `version` в `package.json`;
   - `npm.cmd test`;
   - `npm.cmd run dist`.
2. Проверка в Песочнице Windows:
   - включить компонент «Песочница Windows»;
   - открыть `scripts\sandbox\mochi-test.wsb` — папка `dist` подключена только для чтения;
   - пройти мастер, окно настройки (путь без NVIDIA), удаление.
3. Проверка на своём компьютере поверх копии разработчика: память и настройки на месте.
4. Публикация на GitHub:
   - создать репозиторий;
   - `git push`;
   - Releases → новый тег `v<версия>`;
   - приложить `Mochi-Setup-<версия>.exe`;
   - описание — из README.
5. После публикации: скачать файл со страницы и проверить, что он совпадает.

**`mochi-test.wsb`:** `MappedFolder` — `dist` проекта, `ReadOnly=true`. Путь к проекту — плейсхолдер `C:\path\to\neko-companion\dist` с комментарием, что его надо поправить.

**Заметки:** блок «Не вошло в план 7» в `2026-12-11-stage-3-4-notes.md`:
- подпись кода;
- автообновление;
- галочка «ярлык на рабочем столе»;
- Live2D — следующим.

- [ ] **Step 1: Написать файлы.** Проверка: поиск своей почты и имени по этим четырём файлам ничего не находит (шаблон поиска держать вне репозитория).
- [ ] **Step 2: Проверки конца задачи, коммит:** `docs: README, licenses and the release checklist`.

---

## Ручная проверка с пользователем (после финального ревью)

1. **Копия разработчика.** Запустить Mochi ярлыком «Mochi» (при первом запуске её настройки и характер один раз копируются в `%APPDATA%\neko-companion\config`):
   - она как раньше: память, имя, болтливость на месте;
   - окно настройки само не открывается;
   - в меню есть `Setup…`, оно открывает окно, где всё «уже есть».
2. **Установщик.** Запустить `dist\Mochi-Setup-1.0.0.exe` (синее окно → «Подробнее → Выполнить в любом случае»):
   - мастер на русском;
   - лицензия, выбор папки, установка;
   - ярлык на рабочем столе и в «Пуске».
3. **Первый запуск установленной Mochi:**
   - открывается окно первой настройки: видеокарта и память определены;
   - Ollama и модель «уже есть»;
   - голос — около 4 ГБ.
4. **Голос.** «Начать», через минуту закрыть окно, открыть снова через `Setup…` → «Начать»:
   - загрузка продолжается, а не начинается заново;
   - в конце «Перезапустить Mochi», после перезапуска `` ` `` работает.
5. **Обе копии вместе.** Установленная и копия разработчика не работают одновременно: вторая говорит «я уже здесь».
6. **Удаление** через «Приложения»:
   - вопрос про данные, ответ «Нет»;
   - копия разработчика после этого цела, память на месте.
7. **Песочница Windows** (необязательно, по `docs/release-checklist.md`): чистая установка без NVIDIA:
   - модель поменьше выбрана заранее;
   - предупреждение «нет NVIDIA».
