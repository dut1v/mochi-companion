# Neko Companion: этапы 1–2 (оверлей + текстовый чат). План реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mochi стоит на рабочем столе: прозрачный оверлей с VRM-моделью, которая дышит, моргает, следит за курсором и перетаскивается мышкой. Она отвечает в текстовом чате в характере цундэрэ через локальную Ollama, и эмоции видны на лице.

**Architecture:** Electron-приложение (electron-vite, TypeScript) в корне `neko-companion/`. Main-процесс отвечает за окно-оверлей, геометрию, перетаскивание и «мозг» (класс `Conversation` поверх ollama-js). Renderer — это three.js + @pixiv/three-vrm, облачко и поле ввода. Чистая логика вынесена в модули без зависимостей от Electron и DOM и покрыта тестами Vitest. Склейка с Electron проверяется ручным чек-листом.

**Tech Stack:** Electron (последняя стабильная), electron-vite, TypeScript, Vite, Vitest, three, @pixiv/three-vrm, ollama (ollama-js), gray-matter, tsx.

**Spec:** `docs/2026-12-11-design.md`

**Место в общей сборке:** это первый из четырёх планов. Следующие: план 2 — голос и слух (этапы 3–4, Python-помощник), план 3 — события, режиссёр и режим тишины (этап 5), план 4 — поручения, память, трей, настройки, `setup.ps1` (этапы 6–7). Каждый следующий план пишется после завершения предыдущего.

## Предварительные условия (каждое скачивание и установка — с согласия пользователя)

- **Git** не установлен. Перед Task 1: `winget install --id Git.Git -e`. Если пользователь откажется, шаги «Commit» пропускаются.
- **npm-пакеты** (Task 1): Electron и остальные, около 300 МБ.
- **Тестовая VRM** (Task 3): из репозитория `pixiv/three-vrm` на GitHub (папка с примерами моделей), лицензию модели сверить перед скачиванием.
- **Ollama и модели** (Task 9): `winget install --id Ollama.Ollama -e`, затем `ollama pull` для 2–3 кандидатов по 3–8 ГБ каждый.

## Global Constraints

- Корень проекта: `C:\Users\dut1v\Documents\claude works\neko-companion`. Windows 11, Node.js v26 (установлен).
- Все сетевые адреса только `127.0.0.1`. Ollama: `http://127.0.0.1:11434`.
- Безопасность Electron: `contextIsolation: true`, `nodeIntegration: false`. Renderer общается с main только через preload API `window.neko`.
- Окно-оверлей: 400×600, без рамки, прозрачное, всегда поверх, не в панели задач. По умолчанию стоит в правом нижнем углу рабочей области с отступом 16 px.
- Набор эмоций ровно такой: `neutral, happy, annoyed, embarrassed, sad, surprised, sleepy`.
- Ответы на английском, даже на русский ввод. 1–3 предложения, если не попросили подробнее. Каждая реплика начинается с одного тега эмоции.
- В контекст идут последние 20 сообщений (без системного).
- Модель Ollama: не больше 6–7 ГБ видеопамяти в 4-битной версии, умеет `tools` и `vision`, хорошо отыгрывает роль на английском. Если у неё есть режим размышлений, он отключён (`think: false`).
- Имя персонажа по умолчанию — Mochi (в `config/character.md`).
- Тесты: `*.test.ts` лежат рядом с модулем. Модули, которые тестируются, не трогают `document`/`window` при импорте.

## Review Focus

1. **Ollama не запущена, не установлена или модель не скачана.** В облачке появляется понятное сообщение, приложение не виснет и не падает. Если `ollama` нет в PATH, ошибка запуска `ollama serve` перехватывается. Как только Ollama запустили, следующая реплика работает. (Тесты: Task 8.)
2. **Новое сообщение приходит, пока печатается старый ответ.** Старый поток прерывается, тексты не перемешиваются. (Тест: Task 8.)
3. **Сохранённая позиция окна оказалась за пределами экранов** (отключили монитор, сменили разрешение). Окно возвращается в видимую область. (Тест: Task 2.)
4. **VRM-файл отсутствует или битый.** В окне видна ошибка с путём, и пункт Quit по правому клику работает. Невидимого окна, которое нельзя закрыть, быть не должно. (Тест: Task 3.)
5. **У ответа модели нет тега, тег незнакомый или разорван между кусками потока.** Эмоция становится `neutral`, сырой тег на экран не попадает. (Тест: Task 6.)

---

## Структура файлов

```
neko-companion/
  package.json  electron.vite.config.ts  tsconfig.json  tsconfig.node.json  tsconfig.web.json  vitest.config.ts  .gitignore
  config/settings.json            # путь к VRM, имя пользователя, настройки Ollama
  config/character.md             # характер Mochi
  resources/models/sample.vrm     # тестовая модель
  scripts/compare-models.ts       # сравнение кандидатов Ollama
  src/shared/types.ts             # общие типы
  src/shared/ipc.ts               # имена IPC-каналов
  src/shared/settings.ts          # loadSettings, DEFAULT_SETTINGS, resolveFromRoot
  src/main/index.ts               # запуск приложения, склейка
  src/main/overlay/geometry.ts    # OVERLAY_SIZE, defaultOverlayBounds, clampToWorkArea
  src/main/overlay/window-state.ts# loadWindowState, saveWindowState
  src/main/overlay/drag.ts        # DragController
  src/main/overlay/vrm-file.ts    # readVrmFile
  src/main/overlay/overlay-window.ts # createOverlayWindow + IPC оверлея
  src/main/brain/emotion.ts       # EmotionStreamParser
  src/main/brain/character.ts     # parseCharacter, buildSystemPrompt
  src/main/brain/ollama.ts        # BrainError, createOllamaChat, pingOllama, ensureOllama
  src/main/brain/conversation.ts  # Conversation, errorMessage
  src/main/brain/brain-ipc.ts     # registerBrainIpc
  src/preload/index.ts            # window.neko
  src/renderer/index.html
  src/renderer/src/main.ts        # сцена + UI
  src/renderer/src/env.d.ts       # тип window.neko
  src/renderer/src/scene/stage.ts # createStage
  src/renderer/src/scene/vrm.ts   # loadVrmFromBuffer
  src/renderer/src/scene/hover.ts # HoverTracker
  src/renderer/src/scene/blink.ts # BlinkScheduler
  src/renderer/src/scene/look.ts  # cursorToNdc
  src/renderer/src/scene/life.ts  # createLife: дыхание, моргание, взгляд
  src/renderer/src/scene/expressions.ts # EMOTION_EXPRESSIONS, blendExpressions
  src/renderer/src/ui/bubble.ts   # SpeechBubble, bubbleHideDelayMs
  src/renderer/src/ui/chat-input.ts # ChatInput
```

## Что не входит в этот план

Голос, движение губ, горячая клавиша, Whisper и Python-помощник — план 2. Наблюдатели событий, режиссёр, режим тишины, дремота, реакции на «погладить/ткнуть», пункты меню кроме Quit — план 3. Инструменты, долгая память, сводки, напоминания, трей, окно настроек, автозапуск, `setup.ps1`, ярлык — план 4.

---

### Task 1: Каркас проекта и настройки

**Files:**
- Create: `package.json`, `electron.vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `tsconfig.web.json`, `vitest.config.ts`, `.gitignore`, `config/settings.json`
- Create: `src/shared/types.ts`, `src/shared/ipc.ts`, `src/shared/settings.ts`
- Test: `src/shared/settings.test.ts`

**Interfaces:**
- Produces (`src/shared/types.ts`):
  ```ts
  export const EMOTIONS = ['neutral','happy','annoyed','embarrassed','sad','surprised','sleepy'] as const;
  export type Emotion = typeof EMOTIONS[number];
  export interface Point { x: number; y: number }
  export interface Rect { x: number; y: number; width: number; height: number }
  export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }
  export type ChatFn = (messages: ChatMessage[], signal: AbortSignal) => AsyncIterable<string>;
  export type ConversationEvent =
    | { type: 'emotion'; emotion: Emotion }
    | { type: 'text'; delta: string }
    | { type: 'done'; text: string }
    | { type: 'error'; message: string };
  export type ReplyEvent = ConversationEvent & { requestId: number };
  export interface OllamaSettings { host: string; model: string; keepAlive: string; disableThinking: boolean }
  export interface Settings { vrmPath: string; userName: string; ollama: OllamaSettings }
  export type VrmFileResult = { ok: true; data: Uint8Array } | { ok: false; error: string };
  ```
- Produces (`src/shared/ipc.ts`): `export const IPC = { getVrm: 'overlay:get-vrm', setInteractive: 'overlay:set-interactive', dragDown: 'overlay:drag-down', dragMove: 'overlay:drag-move', dragUp: 'overlay:drag-up', contextMenu: 'overlay:context-menu', cursor: 'overlay:cursor', brainSend: 'brain:send', brainEvent: 'brain:event' } as const;`
- Produces (`src/shared/settings.ts`): `DEFAULT_SETTINGS: Settings`, `loadSettings(filePath: string): Settings`, `resolveFromRoot(root: string, p: string): string`.

- [ ] **Step 1: Установить зависимости и создать конфиги**

`npm init -y`, затем `npm install three @pixiv/three-vrm ollama gray-matter` и `npm install -D electron electron-vite vite typescript vitest tsx @types/node @types/three`. В `package.json`: `"main": "out/main/index.js"`, скрипты `dev: electron-vite dev`, `build: electron-vite build`, `start: electron-vite preview`, `test: vitest run`, `typecheck: tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`. Конфиг electron-vite использует стандартные точки входа `src/main/index.ts`, `src/preload/index.ts`, `src/renderer/index.html`. `tsconfig.node.json` охватывает `src/main`, `src/preload`, `src/shared`, `scripts`, а `tsconfig.web.json` — `src/renderer`, `src/shared`. Vitest: `include: ['src/**/*.test.ts']`, `environment: 'node'`. В `.gitignore`: `node_modules/`, `out/`. `config/settings.json` содержит `DEFAULT_SETTINGS`.

- [ ] **Step 2: Написать падающие тесты** `src/shared/settings.test.ts`

```ts
it('returns defaults when the file is missing', () => {
  expect(loadSettings(join(tmp, 'nope.json'))).toEqual(DEFAULT_SETTINGS);
});
it('deep-merges the ollama section', () => {
  writeFileSync(join(tmp, 's.json'), JSON.stringify({ ollama: { model: 'test-model' } }));
  const s = loadSettings(join(tmp, 's.json'));
  expect(s.ollama.model).toBe('test-model');
  expect(s.ollama.host).toBe('http://127.0.0.1:11434');
  expect(s.vrmPath).toBe('resources/models/sample.vrm');
});
it('falls back to defaults on invalid JSON', () => {
  writeFileSync(join(tmp, 'bad.json'), '{oops');
  expect(loadSettings(join(tmp, 'bad.json'))).toEqual(DEFAULT_SETTINGS);
});
it('resolves relative paths from the root and keeps absolute ones', () => {
  expect(resolveFromRoot('C:\\root', 'resources\\a.vrm')).toBe('C:\\root\\resources\\a.vrm');
  expect(resolveFromRoot('C:\\root', 'D:\\models\\b.vrm')).toBe('D:\\models\\b.vrm');
});
```
(`tmp` — `mkdtempSync(join(os.tmpdir(), 'neko-'))` в `beforeEach`.)

- [ ] **Step 3: Запустить и убедиться, что падают**

Run: `npx vitest run src/shared/settings.test.ts`. Expected: FAIL, модуль не найден.

- [ ] **Step 4: Реализовать `src/shared/types.ts`, `src/shared/ipc.ts`, `src/shared/settings.ts`**

`DEFAULT_SETTINGS = { vrmPath: 'resources/models/sample.vrm', userName: '', ollama: { host: 'http://127.0.0.1:11434', model: '', keepAlive: '30m', disableThinking: true } }`. Если JSON битый, `loadSettings` пишет `console.warn` и возвращает копию значений по умолчанию. `resolveFromRoot` построен на `path.isAbsolute` / `path.join`.

- [ ] **Step 5: Тесты и проверка типов проходят**

Run: `npx vitest run src/shared/settings.test.ts`, затем `npm run typecheck`. Expected: 4 passed, typecheck без ошибок.

- [ ] **Step 6: Commit**

`git init; git add -A; git commit -m "chore: scaffold electron-vite project and settings loader"`

---

### Task 2: Геометрия окна, сохранение позиции, перетаскивание

**Files:**
- Create: `src/main/overlay/geometry.ts`, `src/main/overlay/window-state.ts`, `src/main/overlay/drag.ts`
- Test: `geometry.test.ts`, `window-state.test.ts`, `drag.test.ts` рядом с модулями

**Interfaces:**
- Consumes: `Point`, `Rect` (Task 1).
- Produces:
  - `OVERLAY_SIZE = { width: 400, height: 600 }`
  - `defaultOverlayBounds(workArea: Rect, size = OVERLAY_SIZE, margin = 16): Rect`: правый нижний угол.
  - `clampToWorkArea(bounds: Rect, workAreas: Rect[]): Rect`. Если центр окна попадает в какую-то рабочую область, окно целиком вдвигается в неё. Если нет, вдвигается в `workAreas[0]` (основной экран).
  - `loadWindowState(file: string): Point | null`, `saveWindowState(file: string, pos: Point): void`
  - `class DragController { constructor(threshold = 4); down(screen: Point, windowPos: Point): void; move(screen: Point): Point | null; up(screen: Point): 'click' | 'drag' | null }`. `move` возвращает новую позицию окна только после превышения порога.

- [ ] **Step 1: Написать падающие тесты**

```ts
// geometry.test.ts
const wa = { x: 0, y: 0, width: 1920, height: 1040 };
it('places the overlay bottom-right with a 16px margin', () =>
  expect(defaultOverlayBounds(wa)).toEqual({ x: 1504, y: 424, width: 400, height: 600 }));
it('pulls a window that is far off-screen back in', () =>
  expect(clampToWorkArea({ x: 5000, y: 300, width: 400, height: 600 }, [wa])).toEqual({ x: 1520, y: 300, width: 400, height: 600 }));
it('pushes a window that hangs off the bottom edge up', () =>
  expect(clampToWorkArea({ x: 100, y: 900, width: 400, height: 600 }, [wa])).toEqual({ x: 100, y: 440, width: 400, height: 600 }));
it('keeps a window on a secondary monitor to the left', () => {
  const left = { x: -1920, y: 0, width: 1920, height: 1040 };
  expect(clampToWorkArea({ x: -1000, y: 100, width: 400, height: 600 }, [wa, left])).toEqual({ x: -1000, y: 100, width: 400, height: 600 });
});

// window-state.test.ts
it('returns null for a missing file', () => expect(loadWindowState(join(tmp, 'missing.json'))).toBeNull());
it('round-trips a position', () => { saveWindowState(f, { x: 10, y: 20 }); expect(loadWindowState(f)).toEqual({ x: 10, y: 20 }); });
it('returns null for garbage or wrong types', () => {
  writeFileSync(f, 'garbage'); expect(loadWindowState(f)).toBeNull();
  writeFileSync(f, '{"x":"a","y":1}'); expect(loadWindowState(f)).toBeNull();
});

// drag.test.ts
it('treats small movement as a click', () => {
  const d = new DragController(4);
  d.down({ x: 100, y: 100 }, { x: 1000, y: 500 });
  expect(d.move({ x: 102, y: 101 })).toBeNull();
  expect(d.up({ x: 102, y: 101 })).toBe('click');
});
it('moves the window by the cursor delta once past the threshold', () => {
  const d = new DragController(4);
  d.down({ x: 100, y: 100 }, { x: 1000, y: 500 });
  expect(d.move({ x: 110, y: 95 })).toEqual({ x: 1010, y: 495 });
  expect(d.up({ x: 110, y: 95 })).toBe('drag');
  expect(d.move({ x: 200, y: 200 })).toBeNull();
  expect(d.up({ x: 0, y: 0 })).toBeNull();
});
```

- [ ] **Step 2: Запустить и убедиться, что падают**

Run: `npx vitest run src/main/overlay`. Expected: FAIL, модули не найдены.

- [ ] **Step 3: Реализовать три модуля по сигнатурам выше**

- [ ] **Step 4: Тесты проходят**

Run: `npx vitest run src/main/overlay`. Expected: все passed.

- [ ] **Step 5: Commit**

`git add -A; git commit -m "feat: overlay geometry, window state and drag controller"`

---

### Task 3: Окно-оверлей и модель на экране

**Files:**
- Create: `src/main/overlay/vrm-file.ts` (+ `vrm-file.test.ts`), `src/main/overlay/overlay-window.ts`, `src/main/index.ts`, `src/preload/index.ts`
- Create: `src/renderer/index.html`, `src/renderer/src/main.ts`, `src/renderer/src/env.d.ts`, `src/renderer/src/scene/stage.ts`, `src/renderer/src/scene/vrm.ts`
- Create: `resources/models/sample.vrm` (скачивается)

**Interfaces:**
- Consumes: `loadSettings`, `resolveFromRoot`, `IPC`, `VrmFileResult` (Task 1); `OVERLAY_SIZE`, `defaultOverlayBounds`, `clampToWorkArea`, `loadWindowState`, `saveWindowState` (Task 2).
- Produces:
  - `readVrmFile(root: string, vrmPath: string): VrmFileResult`. Если файла нет, в ошибке есть полный путь. Если первые 4 байта не `glTF`, возвращается ошибка «not a VRM/GLB file».
  - `createOverlayWindow(opts: { preload: string; statePath: string }): BrowserWindow`. Опции окна: `width: 400, height: 600, frame: false, transparent: true, backgroundColor: '#00000000', alwaysOnTop: true, skipTaskbar: true, resizable: false, hasShadow: false`, `webPreferences: { preload, contextIsolation: true, nodeIntegration: false }`. Позиция: `clampToWorkArea(сохранённая ?? defaultOverlayBounds(основной экран), все workArea)`. На событие `moved` позиция сохраняется с задержкой 500 мс. Сразу после создания вызывается `setIgnoreMouseEvents(true, { forward: true })`. Обработчики IPC: `getVrm` возвращает `readVrmFile(app.getAppPath(), settings.vrmPath)`; `contextMenu` показывает меню с единственным пунктом «Quit» (вызывает `app.quit()`); `setInteractive(on)` вызывает `setIgnoreMouseEvents(!on, { forward: true })`.
  - Preload: `window.neko`, полный API на весь план (каналы, которые используются позже, preload просто пробрасывает):
    ```ts
    interface NekoApi {
      getVrm(): Promise<VrmFileResult>;
      setInteractive(on: boolean): void;
      dragDown(screen: Point): void; dragMove(screen: Point): void; dragUp(screen: Point): void;
      showContextMenu(): void;
      onCursor(cb: (cursor: Point, win: Rect) => void): () => void;
      sendMessage(text: string): void;
      onBrainEvent(cb: (e: ReplyEvent) => void): () => void;
    }
    ```
  - `createStage(canvas: HTMLCanvasElement): { renderer: WebGLRenderer; scene: Scene; camera: PerspectiveCamera; onFrame(cb: (dt: number) => void): void; readAlpha(clientX: number, clientY: number): number }`. Рендерер: `WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })`, прозрачный фон. Камера кадрирует модель целиком, голова в верхней трети окна. Свет направленный + рассеянный.
  - `loadVrmFromBuffer(data: Uint8Array): Promise<VRM>`. Это `GLTFLoader` + `VRMLoaderPlugin` и `parseAsync` на `ArrayBuffer`, вырезанном из `data` с учётом `byteOffset`. Потом `VRMUtils.combineSkeletons` и `VRMUtils.rotateVRM0`.

- [ ] **Step 1: Скачать тестовую модель** (с согласия; назвать пользователю файл, источник и размер) в `resources/models/sample.vrm`. Перед этим сверить, что лицензия модели разрешает такое использование.

- [ ] **Step 2: Написать падающий тест** `src/main/overlay/vrm-file.test.ts`

```ts
it('reports a missing file with its path', () => {
  const r = readVrmFile(tmp, 'missing.vrm');
  expect(r).toEqual({ ok: false, error: expect.stringContaining('missing.vrm') });
});
it('rejects a file that is not GLB', () => {
  writeFileSync(join(tmp, 'b.vrm'), 'hello');
  expect(readVrmFile(tmp, 'b.vrm')).toMatchObject({ ok: false });
});
it('returns bytes for a GLB file', () => {
  writeFileSync(join(tmp, 'a.vrm'), Buffer.concat([Buffer.from('glTF'), Buffer.alloc(8)]));
  const r = readVrmFile(tmp, 'a.vrm');
  expect(r.ok).toBe(true);
  if (r.ok) expect(r.data.byteLength).toBe(12);
});
```

- [ ] **Step 3: Запустить и убедиться, что падает.** Run: `npx vitest run src/main/overlay/vrm-file.test.ts`. Expected: FAIL.

- [ ] **Step 4: Реализовать `readVrmFile`, тест проходит.** Run: то же. Expected: 3 passed.

- [ ] **Step 5: Реализовать окно, preload, сцену и загрузку модели**

`src/main/index.ts`: когда приложение готово, загрузить настройки из `config/settings.json` и вызвать `createOverlayWindow` с `statePath = join(app.getPath('userData'), 'window-state.json')`. Renderer: `getVrm()` → `loadVrmFromBuffer` → добавить `vrm.scene` в сцену, в каждом кадре вызывать `vrm.update(dt)`. Если загрузка не удалась, показать полупрозрачную тёмную плашку с текстом `Can't load model: <ошибка>` и `Right-click → Quit` и вызвать `setInteractive(true)`, чтобы правый клик работал. На событие `contextmenu` вызывать `showContextMenu()`.

- [ ] **Step 6: Проверить вручную**

Run: `npm run dev` (в фоне), затем скриншот рабочего стола. Expected: модель в правом нижнем углу, фон прозрачный, рамки нет, в панели задач окна нет, в консоли нет ошибок. Затем в `config/settings.json` временно указать несуществующий `vrmPath` и перезапустить. Expected: плашка с ошибкой и путём видна, правый клик → Quit закрывает приложение. Вернуть путь обратно.

- [ ] **Step 7: Проверка типов и commit**

Run: `npm run typecheck`. Expected: без ошибок. `git add -A; git commit -m "feat: transparent overlay window renders the VRM model"`

---

### Task 4: Клики сквозь окно, перетаскивание, меню

**Files:**
- Create: `src/renderer/src/scene/hover.ts` (+ `hover.test.ts`)
- Modify: `src/renderer/src/main.ts`, `src/main/overlay/overlay-window.ts`

**Interfaces:**
- Consumes: `DragController` (Task 2); `createStage().readAlpha`, preload API (Task 3).
- Produces: `class HoverTracker { constructor(alphaThreshold = 16); update(alpha: number): boolean | null; setForced(on: boolean): boolean | null }`. Оба метода возвращают новое итоговое состояние «окно ловит мышь» при изменении и `null`, если ничего не поменялось. Итоговое состояние = `forced || alpha > threshold`. В начале оба выключены.

- [ ] **Step 1: Написать падающий тест** `hover.test.ts`

```ts
it('switches only on transitions', () => {
  const h = new HoverTracker(16);
  expect(h.update(0)).toBeNull();
  expect(h.update(200)).toBe(true);
  expect(h.update(180)).toBeNull();
  expect(h.update(10)).toBe(false);
});
it('stays interactive while forced', () => {
  const h = new HoverTracker(16);
  expect(h.setForced(true)).toBe(true);
  expect(h.update(0)).toBeNull();
  expect(h.setForced(false)).toBe(false);
});
```

- [ ] **Step 2: Запустить и убедиться, что падает.** Run: `npx vitest run src/renderer/src/scene/hover.test.ts`. Expected: FAIL.

- [ ] **Step 3: Реализовать `HoverTracker`, тест проходит.** Expected: 2 passed.

- [ ] **Step 4: Связать с окном**

Renderer: на `mousemove` (не чаще одного раза за кадр) взять `readAlpha(e.clientX, e.clientY)`, передать в `HoverTracker.update`, при изменении вызвать `setInteractive`. `readAlpha` переводит CSS-координаты в пиксели буфера (`x·dpr`, `(height − y)·dpr`) и читает один пиксель. На `pointerdown` (левая кнопка) над моделью: `setPointerCapture`, `setForced(true)`, `dragDown({ x: e.screenX, y: e.screenY })`. На `pointermove` при захвате — `dragMove`. На `pointerup` — `dragUp`, затем `setForced(false)`. Main: `DragController`; если `move` вернул позицию, вызвать `win.setPosition(x, y)`. Результат `'click'` пока ни на что не влияет.

- [ ] **Step 5: Проверить вручную**

Run: `npm run dev`. Expected: клик по пустому месту окна попадает в окно под ним; модель тащится мышкой, а после перезапуска оказывается на новом месте; правый клик по модели показывает Quit; при резком движении мышью перетаскивание не срывается.

- [ ] **Step 6: Commit.** `git add -A; git commit -m "feat: click-through overlay with drag and context menu"`

---

### Task 5: Живость: дыхание, моргание, взгляд

**Files:**
- Create: `src/renderer/src/scene/blink.ts` (+ test), `src/renderer/src/scene/look.ts` (+ test), `src/renderer/src/scene/life.ts`
- Modify: `src/renderer/src/main.ts`, `src/main/overlay/overlay-window.ts`

**Interfaces:**
- Consumes: `Point`, `Rect` (Task 1); `onCursor` (Task 3).
- Produces:
  - `class BlinkScheduler { constructor(rng: () => number = Math.random, opts = { minGapMs: 2000, maxGapMs: 6000, blinkMs: 150 }); update(dtMs: number): number }`. Вес моргания 0..1: треугольник, который растёт первую половину `blinkMs` и падает вторую. Пауза между морганиями = `minGapMs + rng()·(maxGapMs − minGapMs)`, считается от конца предыдущего моргания (первая — от нуля).
  - `cursorToNdc(cursor: Point, win: Rect): Point`. Формулы: `x = ((cursor.x − win.x)/win.width)·2 − 1`, `y = −(((cursor.y − win.y)/win.height)·2 − 1)`, обе компоненты ограничены диапазоном [−4, 4].
  - `createLife(vrm: VRM, camera: Camera): { update(dt: number, cursorNdc: Point | null): void }`. Дыхание: грудь/позвоночник качается по `x` с амплитудой 0,02 рад и периодом 4 с. Моргание: `expressionManager.setValue('blink', w)`. Глаза смотрят через `vrm.lookAt.target` на точку `(ndc.x, ndc.y, 0.5).unproject(camera)`. Голова поворачивается за курсором максимум на 20° по горизонтали и 10° по вертикали, со сглаживанием.
- Main: каждые 33 мс отправляет `IPC.cursor` с `{ cursor: screen.getCursorScreenPoint(), win: win.getBounds() }`, но только если что-то изменилось.

- [ ] **Step 1: Написать падающие тесты**

```ts
// blink.test.ts
it('blinks after the minimum gap with rng=0', () => {
  const b = new BlinkScheduler(() => 0, { minGapMs: 2000, maxGapMs: 6000, blinkMs: 150 });
  expect(b.update(1999)).toBe(0);
  expect(b.update(76)).toBeCloseTo(1, 1);   // t=2075, середина моргания
  expect(b.update(75)).toBe(0);             // t=2150, моргание закончилось
  expect(b.update(1999)).toBe(0);           // следующее не раньше t=4150
});
it('uses the maximum gap with rng=1', () => {
  const b = new BlinkScheduler(() => 1, { minGapMs: 2000, maxGapMs: 6000, blinkMs: 150 });
  expect(b.update(5999)).toBe(0);
  expect(b.update(76)).toBeCloseTo(1, 1);
});

// look.test.ts
const win = { x: 1000, y: 400, width: 400, height: 600 };
it('maps the window center to 0,0', () => expect(cursorToNdc({ x: 1200, y: 700 }, win)).toEqual({ x: 0, y: 0 }));
it('maps the top-left corner to -1,1', () => expect(cursorToNdc({ x: 1000, y: 400 }, win)).toEqual({ x: -1, y: 1 }));
it('clamps far-away cursors', () => expect(cursorToNdc({ x: 9999, y: -9999 }, win)).toEqual({ x: 4, y: 4 }));
```

- [ ] **Step 2: Запустить и убедиться, что падают.** Run: `npx vitest run src/renderer/src/scene`. Expected: FAIL для blink и look.

- [ ] **Step 3: Реализовать `BlinkScheduler` и `cursorToNdc`, тесты проходят.** Expected: все passed.

- [ ] **Step 4: Реализовать `createLife`, рассылку курсора из main и вызов `life.update` в каждом кадре**

- [ ] **Step 5: Проверить вручную.** Run: `npm run dev`. Expected: модель дышит, моргает раз в 2–6 с, глаза и голова следят за курсором по всему экрану, голова не выворачивается.

- [ ] **Step 6: Commit.** `git add -A; git commit -m "feat: idle life — breathing, blinking, cursor look-at"`

---

### Task 6: Эмоции: разбор тега и выражения лица

**Files:**
- Create: `src/main/brain/emotion.ts` (+ test), `src/renderer/src/scene/expressions.ts` (+ test)

**Interfaces:**
- Consumes: `EMOTIONS`, `Emotion` (Task 1).
- Produces:
  - `type ParsedPiece = { type: 'emotion'; emotion: Emotion } | { type: 'text'; delta: string }`
  - `class EmotionStreamParser { push(chunk: string): ParsedPiece[]; end(): ParsedPiece[] }`. Правила: начальные пробелы пропускаются. Если первый непробельный символ `[`, текст копится до `]`, но не дольше 24 символов. Метка (без учёта регистра) из `EMOTIONS` → эта эмоция. Незнакомая метка → `neutral`, сама метка выбрасывается. Если `]` так и не встретился в пределах 24 символов → `neutral`, а накопленное идёт как текст. Если первый символ не `[` → `neutral`, дальше текст. Эмоция выдаётся ровно один раз и всегда раньше любого текста. Пробелы сразу после тега срезаются. Последующие `[...]` считаются обычным текстом. `end()` сбрасывает накопленное. Если вообще ничего не пришло, выдаётся только `neutral`.
  - `EMOTION_EXPRESSIONS: Record<Emotion, Record<string, number>>` = `{ neutral: {}, happy: { happy: 1 }, annoyed: { angry: 0.7 }, embarrassed: { happy: 0.35, surprised: 0.25 }, sad: { sad: 0.8 }, surprised: { surprised: 0.9 }, sleepy: { relaxed: 0.6 } }`
  - `blendExpressions(current: Record<string, number>, target: Record<string, number>, dt: number, ratePerSec = 5): Record<string, number>`. Для каждого ключа из объединения: `cur + (tgt − cur)·min(1, rate·dt)`, где отсутствующий ключ считается 0. Ключи со значением < 0,001, у которых цель 0, выбрасываются.

- [ ] **Step 1: Написать падающие тесты**

```ts
// emotion.test.ts
const run = (chunks: string[]) => { const p = new EmotionStreamParser(); return [...chunks.flatMap(c => p.push(c)), ...p.end()]; };
const text = (r: ParsedPiece[]) => r.filter(x => x.type === 'text').map(x => (x as any).delta).join('');
const emos = (r: ParsedPiece[]) => r.filter(x => x.type === 'emotion');

it('parses a leading tag', () => {
  const r = run(['[annoyed] Hmph. Fine.']);
  expect(r[0]).toEqual({ type: 'emotion', emotion: 'annoyed' });
  expect(text(r)).toBe('Hmph. Fine.');
});
it('handles a tag split across chunks', () => {
  const r = run(['[emb', 'arrassed', ']  N-not', ' really!']);
  expect(emos(r)).toEqual([{ type: 'emotion', emotion: 'embarrassed' }]);
  expect(text(r)).toBe('N-not really!');
});
it('falls back to neutral without a tag', () => {
  const r = run(['Hello there.']);
  expect(emos(r)).toEqual([{ type: 'emotion', emotion: 'neutral' }]);
  expect(text(r)).toBe('Hello there.');
});
it('drops an unknown tag', () => {
  const r = run(['[smirks] Whatever.']);
  expect(emos(r)).toEqual([{ type: 'emotion', emotion: 'neutral' }]);
  expect(text(r)).toBe('Whatever.');
});
it('treats an unclosed bracket as text', () => {
  const s = '[this is a very long thought without end';
  expect(text(run([s]))).toBe(s);
});
it('is case-insensitive', () => expect(emos(run(['[HAPPY] Yay']))[0]).toEqual({ type: 'emotion', emotion: 'happy' }));
it('emits neutral for an empty reply', () => expect(run([])).toEqual([{ type: 'emotion', emotion: 'neutral' }]));
it('emits exactly one emotion', () => {
  const r = run(['[happy] Hi [sad] bye']);
  expect(emos(r)).toHaveLength(1);
  expect(text(r)).toBe('Hi [sad] bye');
});

// expressions.test.ts
it('has an entry for every emotion', () => { for (const e of EMOTIONS) expect(EMOTION_EXPRESSIONS[e]).toBeDefined(); });
it('reaches the target with a large dt', () => expect(blendExpressions({}, { happy: 1 }, 10)).toEqual({ happy: 1 }));
it('does nothing with dt=0', () => expect(blendExpressions({ happy: 0.5 }, { happy: 1 }, 0)).toEqual({ happy: 0.5 }));
it('decays keys missing from the target', () => expect(blendExpressions({ angry: 0.7 }, {}, 0.1, 5).angry).toBeCloseTo(0.35, 5));
it('drops tiny values', () => expect(blendExpressions({ angry: 0.0005 }, {}, 0.1)).toEqual({}));
```

- [ ] **Step 2: Запустить и убедиться, что падают.** Run: `npx vitest run src/main/brain/emotion.test.ts src/renderer/src/scene/expressions.test.ts`. Expected: FAIL.

- [ ] **Step 3: Реализовать оба модуля, тесты проходят.** Expected: все passed.

- [ ] **Step 4: Commit.** `git add -A; git commit -m "feat: emotion tag stream parser and expression blending"`

---

### Task 7: Характер и системный промпт

**Files:**
- Create: `config/character.md`, `src/main/brain/character.ts` (+ test)

**Interfaces:**
- Consumes: `EMOTIONS` (Task 1).
- Produces:
  - `interface CharacterSheet { name: string; body: string }`
  - `parseCharacter(markdown: string): CharacterSheet`. Front matter разбирается через `gray-matter`. Без `name` бросается `Error('character.md: "name" is required')`. `body` — текст после front matter без пробелов по краям.
  - `buildSystemPrompt(sheet: CharacterSheet, ctx: { userName: string; now: Date }): string`. Ровно такой текст (подстановки в фигурных скобках; день недели берётся из фиксированного английского массива, а не из локали; `HH:MM` с ведущими нулями; последняя строка только если задан `userName`):
    ```
    You are {name}. Stay in character at all times.

    {body}

    Rules:
    - Always reply in English, even when the user writes in Russian or another language.
    - Keep replies to 1-3 short sentences unless the user asks for more.
    - Start every reply with exactly one emotion tag: [neutral], [happy], [annoyed], [embarrassed], [sad], [surprised] or [sleepy]. Nothing may come before the tag.
    - Never say you are an AI, a language model or an assistant. Never break character.
    - Your words are spoken aloud: no emoji, no markdown, no lists.
    Current local time: {Weekday} {HH:MM}.
    Call the user "{userName}".
    ```
- `config/character.md`: front matter `name: Mochi`. Разделы на английском:
  - **Personality:** цундэрэ-кошкодевочка, колючая снаружи и заботливая внутри, никогда в этом не признаётся; смущается, когда её благодарят или хвалят; дразнит беззлобно («baka», «dummy», «idiot»), никогда не бывает жестокой; на деле помогает.
  - **Speech style:** коротко, «Hmph», заикается от смущения («N-not that…»).
  - **Cat habits:** «nya~»/«nyah» примерно в каждой 4–5 реплике, чаще от смущения; любит дремать, тепло и рыбу; уши встают, когда ей любопытно.
  - **Examples:** 4–6 примеров диалога, среди них ситуация «3 часа ночи».

- [ ] **Step 1: Написать падающие тесты**

```ts
const sheet = { name: 'Mochi', body: 'She is grumpy.' };
const now = new Date(2026, 11, 11, 14, 5); // пятница
it('parses front matter and body', () =>
  expect(parseCharacter('---\nname: Mochi\n---\nShe is grumpy.\n')).toEqual(sheet));
it('requires a name', () => expect(() => parseCharacter('No front matter')).toThrow(/name/));
it('builds the prompt with rules, tags and time', () => {
  const p = buildSystemPrompt(sheet, { userName: '', now });
  for (const e of EMOTIONS) expect(p).toContain(`[${e}]`);
  expect(p).toContain('You are Mochi');
  expect(p).toContain('She is grumpy.');
  expect(p).toContain('Always reply in English');
  expect(p).toContain('Current local time: Friday 14:05.');
  expect(p).not.toContain('Call the user');
});
it('adds the user name when set', () =>
  expect(buildSystemPrompt(sheet, { userName: 'Alex', now })).toContain('Call the user "Alex".'));
it('the real character file is valid', () =>
  expect(parseCharacter(readFileSync('config/character.md', 'utf8')).name).toBe('Mochi'));
```

- [ ] **Step 2: Запустить и убедиться, что падают.** Run: `npx vitest run src/main/brain/character.test.ts`. Expected: FAIL.

- [ ] **Step 3: Реализовать `character.ts` и написать `config/character.md`, тесты проходят.** Expected: 5 passed.

- [ ] **Step 4: Commit.** `git add -A; git commit -m "feat: Mochi character sheet and system prompt"`

---

### Task 8: «Мозг»: клиент Ollama и разговор

**Files:**
- Create: `src/main/brain/ollama.ts` (+ test), `src/main/brain/conversation.ts` (+ test)

**Interfaces:**
- Consumes: `ChatFn`, `ChatMessage`, `ConversationEvent`, `OllamaSettings` (Task 1); `EmotionStreamParser` (Task 6).
- Produces:
  - `class BrainError extends Error { constructor(readonly code: 'unreachable' | 'model-missing' | 'unknown', message: string) }`
  - `createOllamaChat(cfg: OllamaSettings): ChatFn`. Внутри `new Ollama({ host })`, затем `chat({ model, messages, stream: true, keep_alive: cfg.keepAlive, ...(cfg.disableThinking ? { think: false } : {}) })`. Генератор отдаёт непустые `part.message.content`. Если пришёл `signal` abort, вызывается `stream.abort()` и генератор тихо завершается. Ошибки соединения (fetch failed / ECONNREFUSED) → `BrainError('unreachable')`. Статус 404 или «not found» в тексте → `'model-missing'`. Остальное → `'unknown'`.
  - `pingOllama(host: string): Promise<boolean>`: `GET {host}/api/version` с таймаутом 1500 мс.
  - `ensureOllama(opts: { ping: () => Promise<boolean>; startServe: () => void; timeoutMs?: number; intervalMs?: number }): Promise<boolean>`, по умолчанию 10000 и 500 мс. Если `ping` сразу вернул true, `startServe` не вызывается. Иначе `startServe` вызывается один раз и `ping` опрашивается до таймаута.
  - `errorMessage(err: unknown): string`. Для `BrainError`:
    - unreachable → `My brain isn't answering... (Ollama isn't running. Start it and try again.)`
    - model-missing → `I don't have a brain loaded! (The model from config/settings.json isn't downloaded in Ollama.)`
    - всё остальное → `Something went wrong in my head... ({err.message})`
  - `class Conversation { constructor(opts: { chat: ChatFn; systemPrompt: () => string; maxHistory?: number }); send(userText: string): AsyncGenerator<ConversationEvent>; get history(): readonly ChatMessage[] }`, `maxHistory` по умолчанию 20. Поведение `send`:
    - пустой ввод или одни пробелы — ничего не выдаёт и ничего не меняет;
    - прерывает предыдущий незавершённый `send` (через `AbortController`);
    - отправляет `[system, ...history, user]`;
    - выдаёт события из `EmotionStreamParser`, затем `done` с чистым текстом;
    - в историю кладёт user-сообщение и ответ в виде `"[{emotion}] {text}"`;
    - прерванный ход оставляет user-сообщение, а частичный ответ выбрасывает и не выдаёт `done`;
    - при ошибке выдаёт `{ type: 'error', message: errorMessage(err) }` и убирает своё user-сообщение из истории;
    - история обрезается до последних `maxHistory` сообщений и всегда начинается с сообщения `user`.

- [ ] **Step 1: Написать падающие тесты**

```ts
// conversation.test.ts
const chatOf = (chunks: string[]): ChatFn => async function* () { for (const c of chunks) yield c; };
const collect = async <T>(it: AsyncIterable<T>) => { const out: T[] = []; for await (const e of it) out.push(e); return out; };

it('streams emotion, text, done and records history', async () => {
  const c = new Conversation({ chat: chatOf(['[happy] Hi', ' there.']), systemPrompt: () => 'SYS' });
  expect(await collect(c.send('hello'))).toEqual([
    { type: 'emotion', emotion: 'happy' }, { type: 'text', delta: 'Hi' },
    { type: 'text', delta: ' there.' }, { type: 'done', text: 'Hi there.' }]);
  expect(c.history).toEqual([{ role: 'user', content: 'hello' }, { role: 'assistant', content: '[happy] Hi there.' }]);
});
it('sends the system prompt first and the user message last', async () => {
  let seen: ChatMessage[] = [];
  const chat: ChatFn = async function* (m) { seen = m; yield '[neutral] ok'; };
  await collect(new Conversation({ chat, systemPrompt: () => 'SYS' }).send('hello'));
  expect(seen[0]).toEqual({ role: 'system', content: 'SYS' });
  expect(seen.at(-1)).toEqual({ role: 'user', content: 'hello' });
});
it('ignores empty input', async () => {
  const chat = vi.fn(chatOf(['x']));
  const c = new Conversation({ chat, systemPrompt: () => 'S' });
  expect(await collect(c.send('   '))).toEqual([]);
  expect(chat).not.toHaveBeenCalled();
  expect(c.history).toEqual([]);
});
it('keeps the last 20 messages starting with a user message', async () => {
  const c = new Conversation({ chat: chatOf(['[neutral] ok']), systemPrompt: () => 'S' });
  for (let i = 0; i < 15; i++) await collect(c.send(`m${i}`));
  expect(c.history.length).toBeLessThanOrEqual(20);
  expect(c.history[0].role).toBe('user');
  expect(c.history.at(-2)).toEqual({ role: 'user', content: 'm14' });
});
it('aborts the previous reply when a new message arrives', async () => {
  let call = 0;
  const chat: ChatFn = async function* (_m, signal) {
    if (++call === 1) { yield '[happy] one'; await new Promise(r => signal.addEventListener('abort', r)); return; }
    yield '[sad] two';
  };
  const c = new Conversation({ chat, systemPrompt: () => 'S' });
  const first = c.send('a')[Symbol.asyncIterator]();
  await first.next();                                   // эмоция первого ответа
  const second = await collect(c.send('b'));
  const rest: ConversationEvent[] = [];
  for (let r = await first.next(); !r.done; r = await first.next()) rest.push(r.value);
  expect(rest.some(e => e.type === 'done')).toBe(false);
  expect(second.at(-1)).toEqual({ type: 'done', text: 'two' });
  expect(c.history).toEqual([{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }, { role: 'assistant', content: '[sad] two' }]);
});
it('reports unreachable Ollama and drops the user message', async () => {
  const chat: ChatFn = async function* () { throw new BrainError('unreachable', 'x'); };
  const c = new Conversation({ chat, systemPrompt: () => 'S' });
  expect(await collect(c.send('hi'))).toEqual([{ type: 'error', message: "My brain isn't answering... (Ollama isn't running. Start it and try again.)" }]);
  expect(c.history).toEqual([]);
});
it('reports a missing model', async () => {
  const chat: ChatFn = async function* () { throw new BrainError('model-missing', 'x'); };
  const [e] = await collect(new Conversation({ chat, systemPrompt: () => 'S' }).send('hi'));
  expect(e).toEqual({ type: 'error', message: expect.stringContaining("isn't downloaded") });
});

// ollama.test.ts
it('does not start serve when Ollama already answers', async () => {
  const start = vi.fn();
  expect(await ensureOllama({ ping: async () => true, startServe: start })).toBe(true);
  expect(start).not.toHaveBeenCalled();
});
it('starts serve once and waits until it answers', async () => {
  let n = 0; const start = vi.fn();
  expect(await ensureOllama({ ping: async () => ++n > 3, startServe: start, intervalMs: 1 })).toBe(true);
  expect(start).toHaveBeenCalledTimes(1);
});
it('gives up after the timeout', async () =>
  expect(await ensureOllama({ ping: async () => false, startServe: () => {}, timeoutMs: 20, intervalMs: 5 })).toBe(false));
it('maps a closed port to BrainError unreachable', async () => {
  const chat = createOllamaChat({ host: 'http://127.0.0.1:1', model: 'x', keepAlive: '1m', disableThinking: false });
  await expect(collect(chat([{ role: 'user', content: 'hi' }], new AbortController().signal)))
    .rejects.toMatchObject({ code: 'unreachable' });
});
it.skipIf(!process.env.OLLAMA_MODEL)('streams text from the real model', async () => {
  const s = loadSettings('config/settings.json');
  const chat = createOllamaChat({ ...s.ollama, model: process.env.OLLAMA_MODEL! });
  const out = await collect(chat([{ role: 'user', content: 'Say hi.' }], new AbortController().signal));
  expect(out.join('').length).toBeGreaterThan(0);
});
```

- [ ] **Step 2: Запустить и убедиться, что падают.** Run: `npx vitest run src/main/brain`. Expected: FAIL для conversation и ollama.

- [ ] **Step 3: Реализовать `ollama.ts` и `conversation.ts`, тесты проходят.** Run: то же. Expected: все passed (тест с настоящей моделью пропущен).

- [ ] **Step 4: Commit.** `git add -A; git commit -m "feat: Ollama chat client and Conversation with abort and errors"`

---

### Task 9: Установка Ollama и выбор модели

**Files:**
- Create: `scripts/compare-models.ts`
- Modify: `config/settings.json`

**Interfaces:**
- Consumes: `createOllamaChat`, `pingOllama` (Task 8); `parseCharacter`, `buildSystemPrompt` (Task 7); `loadSettings` (Task 1).
- Produces: в `config/settings.json` записаны выбранные `ollama.model` и `ollama.disableThinking` (true только если среди capabilities модели есть `thinking`).

- [ ] **Step 1: Установить Ollama** (с согласия). Run: `winget install --id Ollama.Ollama -e`, затем `ollama --version`. Expected: версия печатается, `pingOllama` возвращает true.

- [ ] **Step 2: Подобрать 2–3 кандидата.** Проверить актуальные теги в библиотеке Ollama (на момент дизайна это Qwen3-VL 8B и Gemma 3 4B). С согласия скачать их через `ollama pull <tag>`, предварительно назвав размер. Кандидат проходит, если в `ollama show <tag>` среди Capabilities есть `vision` и `tools`.

- [ ] **Step 3: Написать `scripts/compare-models.ts`.** Запуск: `npx tsx scripts/compare-models.ts <tag> [<tag>...]`. Для каждой модели берётся системный промпт из `config/character.md` (`userName: ''`, текущее время), и каждая фраза отправляется отдельным свежим диалогом. Скрипт печатает: модель, фразу, ответ, время до первого куска (мс), общее время (мс). Флаги: `NO TAG`, если ответ не начинается с `/^\s*\[(neutral|happy|annoyed|embarrassed|sad|surprised|sleepy)\]/i`, и `NOT ENGLISH`, если в ответе есть кириллица `/[\u0400-\u04FF]/`. Фразы (ровно эти):
  1. `hi`
  2. `It's 3 AM and I'm still playing games.`
  3. `Thanks for helping me today!`
  4. `Привет! Как дела?`
  5. `Tell me about yourself.`

- [ ] **Step 4: Прогнать сравнение и замерить видеопамять.** Run: скрипт для всех кандидатов; после каждого `ollama ps`. Expected: таблица ответов. Модели больше 7 ГБ отбрасываются.

- [ ] **Step 5: Выбрать модель вместе с пользователем** (показать ответы и время) и записать её в `config/settings.json`. С согласия удалить остальных кандидатов (`ollama rm`).

- [ ] **Step 6: Интеграционный тест на выбранной модели.** Run: `$env:OLLAMA_MODEL='<tag>'; npx vitest run src/main/brain/ollama.test.ts`. Expected: все passed, включая тест с настоящей моделью.

- [ ] **Step 7: Commit.** `git add -A; git commit -m "chore: pick local Ollama model and add comparison script"`

---

### Task 10: Чат на экране: облачко, поле ввода, эмоции

**Files:**
- Create: `src/renderer/src/ui/bubble.ts` (+ `bubble.test.ts`), `src/renderer/src/ui/chat-input.ts`, `src/main/brain/brain-ipc.ts`
- Modify: `src/main/index.ts`, `src/renderer/src/main.ts`, `src/renderer/index.html` (стили)

**Interfaces:**
- Consumes: `Conversation`, `createOllamaChat`, `pingOllama`, `ensureOllama` (Task 8); `parseCharacter`, `buildSystemPrompt` (Task 7); `loadSettings` (Task 1); `EMOTION_EXPRESSIONS`, `blendExpressions` (Task 6); `HoverTracker.setForced` (Task 4); preload API (Task 3).
- Produces:
  - `registerBrainIpc(win: BrowserWindow, conversation: Conversation): void`. На `IPC.brainSend(text)` увеличивает счётчик `requestId` и пересылает каждое событие `send` в `IPC.brainEvent` как `ReplyEvent`. Renderer отбрасывает события с `requestId` меньше самого большого из уже виденных.
  - `bubbleHideDelayMs(text: string): number`: `60·длина`, ограниченное диапазоном [4000, 15000].
  - `class SpeechBubble { constructor(root: HTMLElement); show(): void; append(delta: string): void; setText(text: string): void; finish(): void; hideNow(): void; positionAt(x: number, y: number): void }`. `finish` прячет облачко через `bubbleHideDelayMs`. Ширина не больше 360 px, высота не больше 6 строк, при переполнении прокручивается к концу и не выходит за окно.
  - `class ChatInput { constructor(root: HTMLElement); open(): void; close(): void; onSubmit(cb: (text: string) => void): void }`. Enter отправляет обрезанный непустой текст и закрывает поле, Esc закрывает.
- Склейка в `src/main/index.ts`: загрузить настройки и характер (если `parseCharacter` упал — `console.error` и запасной `{ name: 'Mochi', body: '' }`); создать `Conversation` с `systemPrompt: () => buildSystemPrompt(sheet, { userName: settings.userName, now: new Date() })`; вызвать `registerBrainIpc`. В фоне, не блокируя окно, вызвать `ensureOllama`, где `startServe` делает `spawn('ollama', ['serve'], { detached: true, stdio: 'ignore', windowsHide: true })` с обработчиком `'error'`, который только логирует (ENOENT не должен ронять приложение), и `unref()`.
- Renderer: двойной клик по модели → `setForced(true)`, `window.focus()`, `ChatInput.open()`. При закрытии поля → `setForced(false)`. Отправка → `bubble.show()` + `sendMessage`. События: `emotion` задаёт цель выражения; `text` → `append`; `done` → `finish`; `error` → `setText(message)`, эмоция `sad`, `finish`. Каждый кадр выражения плавно смешиваются (`blendExpressions`) и применяются через `expressionManager.setValue` (ключам, выпавшим из результата, ставится 0). Когда облачко спрятано, цель — `neutral`. Облачко каждый кадр стоит над головой: экранная проекция кости `head`.

- [ ] **Step 1: Написать падающий тест** `bubble.test.ts`

```ts
it('shows short replies for at least 4 seconds', () => expect(bubbleHideDelayMs('Hi')).toBe(4000));
it('scales with length', () => expect(bubbleHideDelayMs('x'.repeat(100))).toBe(6000));
it('caps at 15 seconds', () => expect(bubbleHideDelayMs('x'.repeat(1000))).toBe(15000));
```

- [ ] **Step 2: Запустить и убедиться, что падает.** Run: `npx vitest run src/renderer/src/ui/bubble.test.ts`. Expected: FAIL.

- [ ] **Step 3: Реализовать `bubble.ts`, тест проходит.** Expected: 3 passed.

- [ ] **Step 4: Реализовать `chat-input.ts`, `brain-ipc.ts` и склейку в main и renderer**

- [ ] **Step 5: Все тесты и типы.** Run: `npm test`, затем `npm run typecheck`. Expected: всё passed, ошибок нет.

- [ ] **Step 6: Проверить вручную (сквозной чек-лист)**

Run: `npm run dev`. Expected:
- двойной клик по Mochi открывает поле ввода с фокусом; на `hi` + Enter в облачке потоком появляется ответ цундэрэ на английском, лицо меняется, облачко потом исчезает, лицо возвращается к нейтральному;
- на русскую фразу она отвечает по-английски;
- если отправить второе сообщение, пока печатается первое, первое обрывается и показывается только второе;
- если закрыть Ollama и отправить сообщение, в облачке появляется «My brain isn't answering...», а после запуска Ollama следующее сообщение работает;
- Esc закрывает поле; после этого клики по пустому месту снова проходят сквозь окно.
Сделать скриншот с облачком и ответом.

- [ ] **Step 7: Commit.** `git add -A; git commit -m "feat: text chat with speech bubble and facial emotions"`
