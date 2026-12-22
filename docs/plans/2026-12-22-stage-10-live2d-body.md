# Neko Companion: этап 10 («Рисованная Mochi»). План реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** в настройках можно выбрать облик: 3D (как сейчас) или рисованная Mochi (Live2D), и рисованная ведёт себя как та же Mochi: взгляд, настроение, касания, разговор, дремота.

**Architecture:**
- **Шов.** `src/renderer/src/avatar/avatar.ts` описывает облик (`Avatar`): на входе намерение тела, эмоция, рот и курсор, на выходе нарисованный кадр, круг головы и точка облачка. Нынешний код VRM уходит за этот интерфейс (`scene/vrm-avatar.ts`), чат-контроллер перестаёт знать про VRM.
- **Рисованный облик** живёт в `src/renderer/src/live2d/`. Почти всё — чистый TypeScript без Live2D и без DOM: движения, лица, поза, жесты, сборка кадра, размещение. SDK трогают только `cubism-runtime.ts` и `cubism-view.ts`.
- **Кадр собирается слоями заново от исходной позы:** цикл покоя → взгляд → настроение и мелкие движения → лицо → жест → веки и рот → физика SDK → хвост.
- **Файлы Live2D** не в git: `vendor/cubism/` (ядро и библиотека, готовит `scripts/setup-cubism.ts` из архива пользователя) и `models/live2d/mochi/` (модель). Нет файлов — программа собирается и работает с одним 3D.

**Tech Stack:** Electron 45.7, electron-vite 6, Vite 8, TypeScript 7, vitest 5, three.js + three-vrm (3D), Live2D Cubism SDK for Web 5 (Core + Framework, WebGL). Новых npm-зависимостей нет.

**Spec:** `docs/2026-12-22-live2d-body-design.md`. Основа: `docs/2026-12-11-design.md` (7.1), `docs/2026-12-17-liveliness-design.md`.

**Место:** ветка `stage-10` от `main` (ffdc9dc), дизайн уже на ней (0f6bb9c). Работа идёт в самом репозитории, без worktree.

**Что нужно от пользователя:** архив `CubismSdkForWeb-*.zip` в «Загрузках» (он скачивает сам и сам принимает условия). Нужен с Task 8, Шаг 6. Задачи 1–7 делаются без него.

## Решения этого плана (принял Claude, пользователь может поправить)

- **Движения и лица проигрывает наш код**, а не библиотека Live2D: так можно держать руку у подбородка сколько нужно, и всё проверяется тестами. От библиотеки берём загрузку модели, рисование и физику.
- **Приветственный взмах** идёт при каждом появлении облика и на событиях `first-today` и `back`. Поворот камеры, речь и остальные события взмаха не дают.
- **Во время жеста слежение за курсором плавно уходит**, голову ведёт сам жест. После жеста возвращается.
- **Один жест за раз.** Новый запрос, пришедший во время жеста, отбрасывается. Исключение — «думаю»: это состояние, и жест начнётся, как только освободится место, если она всё ещё думает.
- **Предел взгляда рисованной:** в сторону 20°, вниз 10°, вверх головой 0. С учётом настроения голова не выходит за ±22° и от −14° до +6° по вертикали.
- **Не больше 60 кадров в секунду** у рисованной.
- **Потеря графического контекста** (сон компьютера, сбой драйвера): рисованный облик перезагружает страницу, иначе Mochi стала бы невидимой.

## Global Constraints

- **Окружение.**
  - Корень `C:\Users\dut1v\Documents\claude works\neko-companion` (в пути есть пробел), ветка `stage-10`.
  - Windows 11, PowerShell 5.1: `&&` нет, звать `npm.cmd` / `npx.cmd`.
- **Файлы Live2D вне git.** `vendor/` и `models/live2d/` в `.gitignore`. В репозиторий не попадают ни ядро, ни библиотека, ни шейдеры, ни модель, ни их куски в тестах. Проверка в конце каждой задачи: `git ls-files vendor models/live2d` ничего не печатает.
- **SDK скачивает только пользователь.** Не качать его самим и не принимать его условия.
- **3D не меняется:** все прежние тесты VRM остаются зелёными без правки ожиданий. Можно менять только пути импорта.
- **Файлы.** Не-ASCII писать только инструментами Write/Edit, UTF-8 без BOM. `config/settings.json` личный: не трогать. `models/mochi.vrm` — только читать. `git add` по путям.
- **Коммиты.** Автор — локальная идентичность «Neko Companion Dev» `<neko-dev@localhost>`. Сообщение заканчивается пустой строкой и `Co-Authored-By:` с моделью, которая писала. Почту пользователя никуда не писать.
- **Проверки в конце каждой задачи**, запускать одновременно, все зелёные:
  - `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:helper`;
  - в `out/main/index.js` остаётся `require("koffi")`; `out/preload/*.js` подключают только `"electron"`.
- **Не запускать** приложение Mochi, собранный установщик и `dist/win-unpacked/Mochi.exe`; `setup.ps1` — только с `-DryRun`. `%APPDATA%\neko-companion` не трогать.
- **Ничего не открывать на экране пользователя.** Проверка картинки идёт в невидимом окне (Task 10).
- **Чистота слоёв.** Файлы `src/renderer/src/live2d/`, кроме `cubism-runtime.ts`, `cubism-view.ts` и `live2d-avatar.ts`, не импортируют `three` и `@pixiv/*` и не трогают `window`, `document` и `Live2DCubismCore`.
- **Имена параметров** модели пишутся полностью, как в файлах: `ParamAngleX`, `ParamEarL`, `ParamHairTail`.
- **Лог.** Только вид события и числа, без текста реплик и без путей профиля.
- **Время и случайность подменяемые**, как в прошлых планах.
- **Публикация, push, слияние** — только по новому «да» пользователя.

## Review Focus

1. **Курсор проходит над её головой.** Голова не поднимается и не дёргается на границе «выше/ниже», вверх идут только глаза. Тест в Task 4.
2. **Быстрый ответ и вопрос следом.** Ответ раньше 0,6 с — рука не поднимается; ответ пришёл, пока рука шла вверх, — жест доигрывает до конца без рывка. Тест в Task 5.
3. **Серия тычков, пока она машет или думает.** Жест рукой не обрывается, кисть не «перещёлкивает», реагируют лицо, уши и хвост. Тест в Task 5.
4. **В настройках выбрана рисованная, а файлов нет или они битые.** Файлов нет — показывается 3D и строка в логе. Файлы битые — понятный текст и путь обратно к 3D. Тест в Task 7, текст в Task 9.
5. **Сон компьютера и масштаб экрана 125–150 %.** После сна Mochi снова видна; на другом масштабе она того же размера, а клики попадают по ней. Тест размещения в Task 6, обработчик в Task 9.

---

### Task 1: Шов: облик и чат без VRM

**Files:**
- Create: `src/renderer/src/avatar/avatar.ts`, `src/renderer/src/scene/vrm-avatar.ts`
- Modify: `src/renderer/src/ui/chat-controller.ts`, `src/renderer/src/main.ts`
- Test: `src/renderer/src/scene/vrm-avatar.test.ts`

**Interfaces:**
- Consumes: `BodyIntent`, `ScreenCircle` из `behavior/body-intent.ts`; `createLife`, `createVrmBody`, `createStage`, `loadVrmFromBuffer`, `blendExpressions`, `EMOTION_EXPRESSIONS`, `disableMouthOverrides` без изменений.
- Produces (`avatar/avatar.ts`):

```ts
export interface AvatarFrame {
  intent: BodyIntent;
  /** The face to show: intent.face, else the reply's emotion. */
  emotion: Emotion;
  /** Mouth opening, 0..MOUTH_MAX. */
  mouth: number;
  cursorNdc: Point | null;
  dozing: boolean;
  /** Her bubble is on screen. */
  talking: boolean;
  /** "…" is on screen: she has no words yet. */
  thinking: boolean;
  /** True for one frame when she greets the user. */
  greet: boolean;
}
export interface Avatar {
  readonly name: string;
  headRegion(): ScreenCircle | null;
  /** Client px: the bubble's bottom centre goes just above this point. */
  bubbleAnchor(): Point | null;
  /** Poses her for this frame (the drawn body also draws here). Call once per frame. */
  update(frame: AvatarFrame, dtSec: number): void;
}
export interface LoadedAvatar {
  avatar: Avatar;
  /** Opacity 0..255 under a client point. */
  readAlpha(clientX: number, clientY: number): number;
  onFrame(cb: (dtSec: number) => void): void;
}
```

- Produces (`scene/vrm-avatar.ts`): `createVrmAvatar(vrm: VRM, camera: Camera, viewport: () => { width: number; height: number }): Avatar` и `loadVrmAvatar(canvas: HTMLCanvasElement, data: Uint8Array): Promise<LoadedAvatar>`.
- Produces (`Chat`): из `ChatDeps` уходят `vrm` и `camera`; уходит `setFaceOverride`; добавляются `readonly thinking: boolean`, `readonly mouth: number`, `placeBubble(at: Point | null): void`. `update(dt)` остаётся: сбрасывает эмоцию, когда показывать нечего, и ведёт рот.

- [ ] **Step 1: Тест** `vrm-avatar.test.ts`. Поддельная VRM записывает `expressionManager.setValue` и порядок вызовов, есть кость `head`.

```ts
it('shows the emotion as expression weights and drives the mouth', …)
// 60 кадров по 1/60 с, emotion 'annoyed', mouth 0.4 -> последнее angry ≈ 0.7 (±0.01), aa = 0.4
it('drops the old face to 0 when the emotion changes', …)
// annoyed 1 с, затем neutral 3 с -> последнее записанное angry = 0
it('updates the VRM last', …)            // последний вызов кадра — vrm.update(dt)
it('puts the bubble anchor 0.22 m above the head bone', …)
// голова на (0, 1.272, 0), камера как в stage.ts, окно 400×600 -> x ≈ 200, y ≈ 158 (±2)
it('has no anchor without a head bone', …)   // null
```

- [ ] **Step 2: Прогнать** `npx.cmd vitest run src/renderer/src/scene/vrm-avatar.test.ts`. Ожидается FAIL: модуля нет.
- [ ] **Step 3: Реализация.** Перенести из чат-контроллера лицо, рот и точку облачка (`HEAD_ANCHOR_OFFSET_M = 0.22`), из `main.ts` — порядок life → body → лица → `vrm.update`. В `main.ts` кадр становится таким:

```ts
const intent = behavior.update(dt * 1000, { emotion: chat.emotion, listening: chat.listening, talking: chat.bubbleVisible, dozing: asleep, busy: chat.busy });
chat.update(dt);
avatar.update({ intent, emotion: intent.face ?? chat.emotion, mouth: chat.mouth, cursorNdc, dozing: asleep, talking: chat.bubbleVisible, thinking: chat.thinking, greet: false }, dt);
chat.placeBubble(avatar.bubbleAnchor());
```

  `asleep = dozing && !chat.bubbleVisible`. `thinking` = показано «…» (`waiting` и облачко видно). `setupPointer` до загрузки получает `readAlpha`, который возвращает 0.
- [ ] **Step 4: Прогнать** тот же тест и весь набор. Ожидается PASS.
- [ ] **Step 5: Коммит** `refactor: the 3D body sits behind the Avatar interface`.

### Task 2: Сигнал «здороваюсь» и общие части движения

**Files:**
- Create: `src/renderer/src/ui/greeting.ts`, `src/renderer/src/behavior/body-motion.ts`, `src/renderer/src/scene/attention.ts`
- Modify: `src/shared/types.ts`, `src/main/brain/turns.ts`, `src/main/events/event-speaker.ts`, `src/renderer/src/ui/chat-controller.ts`, `src/renderer/src/main.ts`, `src/renderer/src/scene/vrm-body.ts`, `src/renderer/src/scene/life.ts`
- Test: `ui/greeting.test.ts`, `scene/attention.test.ts`, дополнения в `turns.test.ts` и `event-speaker.test.ts`

**Interfaces:**
- Produces:
  - `TurnStartEvent = { type: 'start'; greet?: true }`; `EventTurnInput = { note: string; line?: CannedLine; greet?: true }`. `greet` ставится только для `first-today` и `back`; в остальных случаях ключа нет, поэтому прежние ожидания тестов для других событий не меняются.
  - `class Greeting { start(greet: boolean): void; shown(): void; drop(): void; take(): boolean }`; `Chat.takeGreeting(): boolean`.
  - `behavior/body-motion.ts`: перенос `actionEnvelope`, `ActionTimer`, `SWAY_PERIOD_S`, `WAG_PERIOD_S`, `LASH_PERIOD_S`, `SWISH_PERIOD_S`, `LASH_SNAP` из `vrm-body.ts` (там остаётся реэкспорт для тестов).
  - `scene/attention.ts`:

```ts
export interface AttentionInput { cursorNdc: Point | null; minClosed: number; forceOpen: boolean; dozing: boolean }
export interface AttentionState {
  /** Eyelids, 0 open .. 1 shut: blink, doze and the floor together. */
  closed: number;
  /** Smoothed cursor, -1..1 (right and up are positive), faded out by dozing. */
  x: number; y: number;
  /** Smoothed doze head drop, 0..1. */
  drop: number;
}
export class Attention {
  constructor(blink?: BlinkScheduler);
  update(dtSec: number, input: AttentionInput): AttentionState;
}
```

- [ ] **Step 1: Тесты.**

```ts
// greeting.test.ts
start(true); expect(take()).toBe(false); shown(); expect(take()).toBe(true); expect(take()).toBe(false);
start(false); shown(); expect(take()).toBe(false);
start(true); drop(); shown(); expect(take()).toBe(false);     // реплику вытеснил пользователь
// attention.test.ts
it('eases toward the cursor at 6/s')      // cursor {1,-1}, 1 с по 1/60 -> x ≈ 0.9975, y ≈ -0.9975 (±0.002)
it('clamps a far cursor to 1')            // cursor {9, 0}, 3 с -> x ≤ 1
it('dozing lets go of the cursor and drops the head')  // 3 с -> |x| < 0.01, drop > 0.99, closed = 1
it('forceOpen wakes her at once')         // после дремоты один кадр 0.016 -> closed = 0
// event-speaker.test.ts
expect(startEvent).toHaveBeenCalledWith({ note, greet: true });              // back
expect(startEvent.mock.calls[0]![0]).not.toHaveProperty('greet');            // download-done
// turns.test.ts: startEvent({ note, line, greet: true }) -> первое событие { type: 'start', greet: true, requestId }
```

  Ожидания `event-speaker.test.ts` для `back` дополняются ключом `greet: true`.
- [ ] **Step 2: Прогнать** `npx.cmd vitest run src/renderer/src/ui/greeting.test.ts src/renderer/src/scene/attention.test.ts src/main/events src/main/brain/turns.test.ts`. Ожидается FAIL на новых проверках.
- [ ] **Step 3: Реализация.** `life.ts` берёт веки и голову из `Attention`: `yaw = x · 20°`, `pitch = −y · 10° + drop · DOZE_HEAD_DEG`. `life.test.ts` не меняется. В `main.ts` `greet` = первый кадр облика или `chat.takeGreeting()`.
- [ ] **Step 4: Прогнать** весь набор. Ожидается PASS, включая нетронутые `life.test.ts` и `vrm-body.test.ts`.
- [ ] **Step 5: Коммит** `feat: greeting signal; head, eyelid and action timing no longer depend on VRM`.

### Task 3: Движения и лица из файлов модели

**Files:**
- Create: `src/renderer/src/live2d/motion-clip.ts`, `src/renderer/src/live2d/face.ts`
- Test: `live2d/motion-clip.test.ts`, `live2d/face.test.ts`

**Interfaces (produces):**

```ts
// motion-clip.ts
export interface MotionClip {
  readonly durationSec: number;
  readonly ids: readonly string[];
  /** Curve value at a time (clamped to the clip); undefined when the clip has no such curve. */
  value(id: string, tSec: number): number | undefined;
}
/** Throws Error('bad motion3.json: …') when the text is not a usable motion. */
export function parseMotion(json: unknown): MotionClip;

// face.ts
export type FacePreset = Readonly<Record<string, number>>;
/** Only "Overwrite" expressions are supported: every one of ours is. Throws Error('bad exp3.json: …'). */
export function parseExpression(json: unknown): FacePreset;
export const FACE_OF: Record<Emotion, string | null>;
export const FACE_RATE_PER_S = 5;
export class FaceMixer {
  constructor(presets: Readonly<Record<string, FacePreset>>);
  update(face: string | null, dtSec: number): void;
  /** value -> value + sum(weight * (target - value)) for every parameter a face sets. */
  apply(values: Map<string, number>): void;
}
```

`FACE_OF`: neutral `null`, happy `happy`, annoyed `angry`, embarrassed `embarrassed`, sad `sad`, surprised `surprise`, sleepy `gentle`.

Формат `Segments`: первая точка `[t, v]`, дальше куски: `0` линейный (`t, v`), `1` Безье (`t1, v1, t2, v2, t, v`), `2` ступенька (держит старое значение до `t`), `3` обратная ступенька (сразу новое). У модели `AreBeziersRestricted: true` и опорные точки ровно на третях, поэтому доля `u = (t − t0) / (t3 − t0)`, а значение — обычный кубический Безье по `v`. Берутся только кривые с `Target: "Parameter"`. Поиск куска двоичный: в циклах покоя десятки тысяч кусков.

- [ ] **Step 1: Тесты.**

```ts
// motion-clip: файл-образец пишется прямо в тесте
line [0,0, 0,1,10]                      -> value(0.25) = 2.5
bezier [0,0, 1,1/3,0,2/3,1,1,1]         -> value(0.5) = 0.5, value(0.25) = 0.15625
stepped [0,0, 2,1,5]                    -> value(0.99) = 0, value(1) = 5
inverse stepped [0,0, 3,1,5]            -> value(0) = 0, value(0.01) = 5
value(-1) = первое, value(99) = последнее, value нет кривой = undefined
PartOpacity-кривая пропускается; parseMotion({}) и обрезанный Segments бросают 'bad motion3.json'
// face
FaceMixer({happy:{ParamCheek:1}, sad:{ParamCheek:0, ParamTears:1}}):
  update('happy') 3 с -> ParamCheek из 0.2 становится ≈ 1 (±0.01)
  смена на 'sad': шаг ParamCheek между соседними кадрами по 1/60 с < 0.1
  update(null) 3 с -> значение возвращается к 0.2 (±0.01)
неизвестное имя лица ведёт себя как null; Blend 'Add' бросает 'bad exp3.json'
```

- [ ] **Step 2: Прогнать** `npx.cmd vitest run src/renderer/src/live2d`. Ожидается FAIL.
- [ ] **Step 3: Реализация** обоих файлов.
- [ ] **Step 4: Прогнать** тот же набор. Ожидается PASS.
- [ ] **Step 5: Коммит** `feat: Live2D motions and faces are read and blended by our own code`.

### Task 4: Поза: взгляд, уши, хвост, настроение

**Files:**
- Create: `src/renderer/src/live2d/pose.ts`
- Test: `src/renderer/src/live2d/pose.test.ts`

**Interfaces:**
- Consumes: `AttentionState`, `BodyIntent`, `ActionTimer`, периоды хвоста (Task 2).
- Produces:

```ts
export interface PoseFrame {
  /** Added to the idle values before the face and the gesture. */
  add: ReadonlyMap<string, number>;
  /** Added to ParamHairTail / ParamEndTail after physics. */
  tail: ReadonlyMap<string, number>;
}
export class Live2dPose {
  /** `follow` 0..1: how much she follows the cursor (0 while a gesture leads her head). */
  update(intent: BodyIntent, look: AttentionState, follow: number, dtSec: number): PoseFrame;
}
```

**Значения** (стартовые, уточняются в Task 10):

| Что | Значение |
|---|---|
| Уши `ParamEarL`, `ParamEarR` (одинаковый знак) | rest 0, up 10, forward 12, back −13, side −6, droop −11, soft −8; скорость 8/с; дёрнуть ухом: −12 на пике только у своей стороны; итог в ±15 |
| Хвост, размах `ParamHairTail` | sway 0,25; wag 0,5; lash 0,75 (волна с `LASH_SNAP`); swish 0,4; still 0; limp постоянно +0,7; смена режима 6/с; махнуть хвостом: 0,8 на пике, стороны чередуются |
| Кончик `ParamEndTail` | та же волна × 1,1 с отставанием на 0,15 периода |
| Взгляд | `ParamAngleX += 20·x`; `ParamAngleY += 10·min(0, y) − 8·drop`; `ParamEyeBallX += 0,6·x`; `ParamEyeBallY += 0,9·y` при y > 0, `0,5·y` при y < 0 |
| clasped | `ParamAngleX` −7, `ParamAngleY` −4, `ParamEyeBallX` −0,4, `ParamEyeBallY` −0,3, `ParamShrug` 0,3 |
| droop | `ParamAngleY` −6, `ParamShrug` −0,7, `ParamBodyLift` −0,3 |
| guard | `ParamShrug` 0,7, `ParamBodyLift` −0,2 |
| crossed | `ParamShrug` 0,2 |
| Скорость смены позы | 3/с, для guard 12/с |
| shift | `ParamHip` ±0,7, стороны чередуются |
| glance | `ParamAngleX` 12·dir, `ParamEyeBallX` 0,5·dir |
| stretch | `ParamBodyLift` 0,8, `ParamShrug` 0,8, уши −8, `ParamHairTail` −0,6 |
| flinch (сила s) | `ParamBodyLift` −0,6·s, `ParamShrug` 0,9·s, `ParamAngleY` −5·s |
| Предел суммы | `ParamAngleX` ±22, `ParamAngleY` от −14 до 6 |

- [ ] **Step 1: Тесты.** Помощник `run(intent, look, seconds)` гоняет кадры по 1/60 с.

```ts
it('never lifts the head toward a cursor above her')
// для y от -1 до 1 шагом 0.05: AngleY ≤ 0; между соседними y изменение AngleY ≤ 0.5; при y > 0 растёт только EyeBallY
it('turns up to 20 degrees to the side')            // x = 1 -> AngleX = 20; follow 0 -> 0
it('stays inside the head limits with mood on top') // clasped, x = -1, y = -1, drop 1, glance -1: AngleX ≥ -22, AngleY ≥ -14
it('perks both ears when happy and lowers them when sad')  // up -> 10 (±0.1); droop -> -11 (±0.1)
it('twitches one ear only')                         // ear-twitch left: пик EarL < -8, EarR = 0
it('wags wider and faster than it sways')           // за 4 с: размах и число смен знака wag > sway
it('a limp tail hangs still')                       // 3 с limp: HairTail ≈ 0.7, разброс последней секунды < 0.01
it('blends tail modes without a jump')              // sway -> lash: шаг между кадрами < 0.2
it('returns to rest: nothing accumulates')          // все действия, затем 10 с покоя: каждый add по модулю < 0.01
```

- [ ] **Step 2: Прогнать** `npx.cmd vitest run src/renderer/src/live2d/pose.test.ts`. Ожидается FAIL.
- [ ] **Step 3: Реализация** `pose.ts` с таблицами в начале файла.
- [ ] **Step 4: Прогнать.** Ожидается PASS.
- [ ] **Step 5: Коммит** `feat: the drawn body's ears, tail, look and mood poses`.

### Task 5: Жесты

**Files:**
- Create: `src/renderer/src/live2d/gestures.ts`
- Test: `src/renderer/src/live2d/gestures.test.ts`

**Interfaces (produces):**

```ts
export type GestureId = 'wave' | 'think' | 'sulk' | 'puff';
export interface GestureSpec {
  /** File in the model folder. */
  file: string;
  /** Uses an arm: the hand drawing changes inside it, so it always plays to the end and is never cut. */
  arm: boolean;
  fadeInSec: number;
  fadeOutSec: number;
  /** While she is still thinking, time goes back and forth inside this span. */
  hold?: readonly [number, number];
}
export const GESTURES: Record<GestureId, GestureSpec>;
export interface GestureInput { crossed: boolean; thinking: boolean; dozing: boolean; greet: boolean }
/** Arm and hand parameters: they start and end in the rest pose, so they always play at full weight. */
export const ARM_PARAM = /^Param(Arm|Elbow|Wrist|Depth|Foreshorten|Upper|Sign|Grip|HandTurn|Curl|Fan)/;
/** `weight` is for everything else in the gesture: head, gaze, face, body. */
export interface PlayingGesture { id: GestureId; timeSec: number; weight: number }
export class Gestures {
  constructor(durations: Readonly<Record<GestureId, number>>);
  update(input: GestureInput, dtSec: number): PlayingGesture | null;
}
```

**Значения:** `wave` → `motions/wave_gesture.motion3.json`, рука. `think` → `motions/think.motion3.json`, рука, удержание `[1.4, 1.75]`, внутри него скорость 0,25. `sulk` → `motions/custom_sulk.motion3.json`, `puff` → `motions/custom_cheek_puff.motion3.json`, оба без руки. У всех вход 0,2 с и выход 0,25 с. Вес нужен потому, что цикл покоя держит голову до 3° в стороне от начала жеста: без плавного входа она бы дёрнулась. `THINK_DELAY_S = 0.6`, `CROSSED_GAP_S = 8`.

**Правила:**
- `greet` ждёт места не дольше 3 с, потом пропадает.
- `crossed` срабатывает на переходе false → true, `sulk` и `puff` по очереди, не чаще раза в `CROSSED_GAP_S`; если жест уже идёт, запрос отбрасывается.
- `thinking` дольше `THINK_DELAY_S` просит `think` один раз за непрерывное ожидание; занято — просит снова в следующем кадре.
- Когда одновременно доступны несколько: `greet`, затем `crossed`, затем `think`.
- В дремоте новые жесты не начинаются, начатый доигрывает.
- Когда думать больше не нужно, время идёт вперёд с обычной скоростью с того места, где было.

- [ ] **Step 1: Тесты** (длительности: wave 2,53; think 2,9; sulk и puff 3,6).

```ts
it('a quick answer raises no hand')              // thinking 0.5 с, потом нет -> всё время null
it('keeps the hand at the chin while thinking')  // thinking 20 с: после 3 с всегда think, timeSec в [1.4, 1.75]
it('time never jumps')                           // весь think: |Δt| между кадрами ≤ 1/60 + 1e-6
it('an answer while the hand rises lets the gesture finish')  // thinking до 1.0 с: потом think до 2.9 и null
it('pokes never cut an arm gesture')             // wave идёт, crossed мигает каждый кадр: id = wave и время растёт до 2.53
it('alternates sulk and puff, at most once in 8 s')  // фронты crossed на 0, 5, 10 с -> sulk, ничего, puff
it('crossed held on starts one gesture only')
it('every gesture eases in and out')             // wave и sulk: weight 0..1..0, шаг между кадрами ≤ 0.1
it('waves once for a greeting, even if it waits for a free moment')
it('starts nothing while dozing')
it('a second question right after the first raises the hand again')
```

- [ ] **Step 2: Прогнать** `npx.cmd vitest run src/renderer/src/live2d/gestures.test.ts`. Ожидается FAIL.
- [ ] **Step 3: Реализация.**
- [ ] **Step 4: Прогнать.** Ожидается PASS.
- [ ] **Step 5: Коммит** `feat: gestures of the drawn body: wave, thinking hand, sulk`.

### Task 6: Сборка кадра и место на экране

**Files:**
- Create: `src/renderer/src/live2d/frame-mixer.ts`, `src/renderer/src/live2d/placement.ts`, `src/renderer/src/live2d/frame-gate.ts`
- Test: `live2d/frame-mixer.test.ts`, `live2d/placement.test.ts`, `live2d/frame-gate.test.ts`

**Interfaces:**
- Consumes: `MotionClip`, `FaceMixer`, `FACE_OF`, `Live2dPose`, `Gestures`, `GESTURES`, `Attention`, `AvatarFrame`.
- Produces:

```ts
// frame-mixer.ts
export interface ParamRange { min: number; max: number; def: number }
export interface MochiRig {
  params: ReadonlyMap<string, ParamRange>;
  /** Parameters physics writes: motions never set them. */
  physicsOutputs: ReadonlySet<string>;
  /** idle = motions/L.motion3.json, talk = motions/S.motion3.json. */
  clips: Readonly<Record<'idle' | 'talk' | GestureId, MotionClip>>;
  faces: Readonly<Record<string, FacePreset>>;
}
export interface MixedFrame { values: ReadonlyMap<string, number>; tail: ReadonlyMap<string, number> }
export class FrameMixer {
  constructor(rig: MochiRig, attention?: Attention);
  next(frame: AvatarFrame, dtSec: number): MixedFrame;
}
export const SLEEPY_EYELIDS = 0.35;

// placement.ts — для окна width × height в client px
export interface Placement {
  /** Side of the model's square canvas and its left/top corner. */
  side: number; left: number; top: number;
  head: ScreenCircle;
  bubble: Point;
}
export function placeFigure(width: number, height: number): Placement;

// frame-gate.ts
/** Lets at most maxFps frames through; returns the seconds since the last one (≤ 0.1), or null to skip. */
export class FrameGate { constructor(maxFps: number); next(nowMs: number): number | null }
```

**Порядок слоёв в `next`:**
1. Значения по умолчанию всех параметров.
2. Циклы: `idle` и `talk` идут всегда, каждый по своей длине; вес `talk` стремится к 1, когда `talking && !thinking`, скорость 2/с. Не берутся: `ParamEyeLOpen`, `ParamEyeROpen`, `ParamMouthOpenY` и выходы физики.
3. `pose.add`; `follow` стремится к 0 во время жеста и к 1 без него, скорость 6/с.
4. Лицо `FACE_OF[emotion]`.
5. Жест от `Gestures` (`crossed` = `intent.arms === 'crossed'`; `thinking`, `dozing` и `greet` — из `AvatarFrame`): `value + weight · (clip − value)` для кривых жеста, кроме век, рта и выходов физики. Для `ARM_PARAM` вес всегда 1.
6. Веки: `ParamEye{L,R}Open = открытость из жеста (1 без жеста, с весом) · (1 − closed)`. Нижняя граница век — максимум из `intent.eyelids` и `SLEEPY_EYELIDS` при `sleepy`.
7. `ParamMouthOpenY = mouth`.
8. Каждое значение в пределах своего параметра.

**Размещение** (у 3D-Mochi верх ушей на 150 px, подошвы на 547 px окна высотой 600): в квадрате модели 960 единиц верх 22,5, низ 945, середина тела 480; голова — круг с центром (480; 108) и радиусом 86. Масштаб `397 / 922,5` px на единицу при высоте 600, для другой высоты пропорционально; середина тела на середине ширины. Точка облачка — середина тела на высоте верха ушей.

- [ ] **Step 1: Тесты.** Крошечный набор: 12 параметров, движения из тестовых JSON.

```ts
it('a blink never undoes a wink of the gesture')     // жест держит ParamEyeROpen 0, closed 0 -> R 0, L 1
it('closes both eyes while dozing')                  // 3 с дремоты: оба 0
it('the mouth follows the voice, not the motions')   // mouth 0.5 -> 0.5, хотя в движении кривая 1
it('the gesture leads the head')                     // cursor x = 1, идёт think: через 1 с AngleX = значению кривой (±0.5)
it('the arm starts at once, the head eases in')      // первый кадр wave: ParamArmR = кривой, ParamAngleY сдвинулся меньше чем на 0.5°
it('physics outputs are left alone')                 // ParamHairLockL в values = def
it('every value is finite and inside its range')     // 30 с случайных входов с фиксированным генератором
it('one frame to the next never jumps')              // те же 30 с: изменение за кадр ≤ 25 % диапазона; ParamSignL/R и веки не в счёт
it('is the same after a long run')                   // 10 минут покоя без случайности: значения = кривым цикла, накопления нет
// placement
placeFigure(400, 600) -> side ≈ 413.1, left ≈ -6.6, top ≈ 140.3, head ≈ {200, 186.8, 37.0}, bubble = {200, 150}   (±0.2)
placeFigure(800, 1200) -> всё ровно вдвое больше
// frame-gate, 60 к/с
120 Гц: из 240 кадров пропускает 118–122; сумма dt = прошедшему времени (±1 кадр)
60 Гц с дрожанием ±1 мс: пропускает не меньше 95 % кадров
после паузы 5 с dt = 0.1
```

- [ ] **Step 2: Прогнать** `npx.cmd vitest run src/renderer/src/live2d`. Ожидается FAIL на новых файлах.
- [ ] **Step 3: Реализация** трёх файлов.
- [ ] **Step 4: Прогнать.** Ожидается PASS.
- [ ] **Step 5: Коммит** `feat: the drawn body's frame is mixed from layers`.

### Task 7: Выбор облика: настройки и файлы модели

**Files:**
- Create: `src/main/overlay/live2d-files.ts`
- Modify: `src/shared/types.ts`, `src/shared/settings.ts`, `src/shared/ipc.ts`, `src/preload/index.ts`, `src/main/overlay/overlay-window.ts`, `src/main/settings/settings-patch.ts`, `src/main/settings/settings-service.ts`, `src/main/index.ts`, `src/renderer/settings.html`, `src/renderer/src/settings/main.ts`, `src/renderer/src/main.ts`, `config/settings.default.json`, `.gitignore`
- Test: `overlay/live2d-files.test.ts`, дополнения в `settings.test.ts`, `settings-patch.test.ts`, `settings-service.test.ts`, `settings-file.test.ts`

**Interfaces (produces):**

```ts
// shared/types.ts
export type BodyKind = 'vrm' | 'live2d';
// Settings и SettingsForm получают body: BodyKind; SettingsView — live2dAvailable: boolean
export type BodyFilesResult =
  | { ok: true; kind: 'vrm'; data: Uint8Array }
  | { ok: true; kind: 'live2d'; files: Record<string, Uint8Array> } // key: path inside the model folder, '/'
  | { ok: false; error: string };
// IPC: getVrm -> getBody: 'overlay:get-body'; NekoApi.getBody(): Promise<BodyFilesResult>

// main/overlay/live2d-files.ts
export const LIVE2D_DIR = 'models/live2d/mochi';
export const LIVE2D_MODEL = 'Mochi.model3.json';
export const LIVE2D_RUNTIME = ['cubism/live2dcubismcore.min.js', 'cubism/framework.js'] as const;
export function live2dAvailable(o: { contentRoot: string; pageDir: string; exists(p: string): boolean }): boolean;
/** The model file and everything it refers to except DisplayInfo. */
export function readLive2dFiles(contentRoot: string): BodyFilesResult;
export function readBody(o: { contentRoot: string; body: BodyKind; vrmPath: string; available: boolean; log(l: string): void }): BodyFilesResult;
```

- `pageDir`: папка собранной страницы (`out/renderer`), в режиме `dev` — `vendor/cubism/public`.
- `validatePatch(input, root, checkVrm, live2dAvailable: boolean)`; `SettingsServiceDeps` получает `live2dAvailable(): boolean`, `apply.vrmChanged` переименован в `apply.bodyChanged`.
- Страница перезагружается, если сменился `body` или сменился `vrmPath` при `body: 'vrm'`.

- [ ] **Step 1: Тесты.**

```ts
// settings: нет ключа -> 'vrm'; 'live2d' читается; 'fbx' -> 'vrm' и предупреждение '[settings] body …'
// settings-file: запись body в файл без такого ключа добавляет его и не трогает остальное
// settings-patch: body 'live2d' при available=false -> errors.body = 'This copy has no drawn Mochi.'; body 'x' -> 'Pick 3D or Drawn.'
// settings-service: смена body -> bodyChanged один раз; смена vrmPath при body 'live2d' -> bodyChanged не зовётся
// live2d-files (временная папка с маленьким model3.json):
//   файлы: модель, moc, текстура, физика, все движения и лица, без DisplayInfo; ключи с '/'
//   ссылка '../secret.txt' или 'C:/x' -> { ok: false }, файл не читается
//   нет moc -> { ok: false, error содержит 'Mochi.moc3' и не содержит путь профиля }
//   live2dAvailable: false, если нет любого из трёх файлов (модель, ядро, библиотека)
//   readBody: body 'live2d', available false -> результат VRM и log('[overlay] the drawn body is not in this copy, showing 3D')
```

- [ ] **Step 2: Прогнать** эти файлы тестов. Ожидается FAIL.
- [ ] **Step 3: Реализация.** Окно настроек, раздел Mochi:

```html
<div class="row">
  <span class="name" style="flex: 0 0 210px">Look</span>
  <label><input type="radio" name="body" value="vrm" /> 3D</label>
  <label><input type="radio" name="body" value="live2d" /> Drawn (Live2D)</label>
  <span id="live2dMissing" class="hint" hidden>not included in this copy</span>
  <span class="error" data-error="body"></span>
</div>
```

  «Model (VRM)» становится «3D model (VRM)». При `live2dAvailable: false` переключатель `live2d` выключен и видна подсказка. В `.gitignore` добавить `vendor/` и `models/live2d/`. В `renderer/src/main.ts` ветка `kind: 'live2d'` пока показывает ошибку `the drawn body is not built yet` (её заменяет Task 9; до Task 8 `live2dAvailable` всегда false, пользователь этого не увидит).
- [ ] **Step 4: Прогнать** весь набор. Ожидается PASS. `git status --short` не показывает `config/settings.json`.
- [ ] **Step 5: Коммит** `feat: a setting for her look: 3D or drawn`.

### Task 8: Подготовка SDK, сборка и установщик

**Files:**
- Create: `scripts/setup-cubism.ts`, `scripts/cubism-entry.ts`, `build/license.txt`
- Modify: `electron.vite.config.ts`, `src/main/launch/build-check.ts`, `scripts/check-release-files.ts`, `electron-builder.yml`, `package.json` (скрипт `setup:cubism`), `tsconfig.node.json`, `THIRD_PARTY_NOTICES.md`; `src/renderer/index.html` — только если этого требует Шаг 7
- Test: `scripts/setup-cubism.test.ts`, дополнения в `scripts/check-release-files.test.ts`, `src/main/launch/build-check.test.ts`

**Interfaces (produces):**

```ts
// setup-cubism.ts
/** Newest CubismSdkForWeb-*.zip by its version, e.g. 5-r.5 > 5-r.4 > 4-r.7. */
export function pickSdkZip(names: string[]): string | null;
/** What to take out of the unpacked SDK; throws when it is not the SDK for Web. */
export function planSdkFiles(paths: string[]): { core: string; frameworkSrc: string; shaders: string[]; licenses: string[] };
```

Команда: `npm.cmd run setup:cubism [-- путь\к\архиву.zip]`. Без пути ищет в `%USERPROFILE%\Downloads`. Результат:

```
vendor/cubism/public/cubism/live2dcubismcore.min.js   как в SDK, без изменений
vendor/cubism/public/cubism/framework.js              IIFE, глобальное имя MochiCubism
vendor/cubism/licenses/                               LICENSE.md ядра и библиотеки, RedistributableFiles.txt, если есть
vendor/cubism/version.txt                             имя архива
```

- Распаковка во временную папку внутри `vendor/cubism/` системным `%SystemRoot%\System32\tar.exe`, потом она удаляется. Библиотека собирается через `build()` из `vite` (уже в проекте): `configFile: false`, `lib: { formats: ['iife'], name: 'MochiCubism' }`, без минификации.
- `cubism-entry.ts` хранит только имена: `CubismFramework`, `Option`, `LogLevel`, `CubismUserModel`, `CubismModelSettingJson`, `CubismMatrix44`, `CubismPhysics`, `CubismRenderer_WebGL`; к ним скрипт дописывает `shaders: Record<имя файла, текст>` из `Framework/Shaders/WebGL` через `?raw`. Файл исключён из `tsconfig.node.json`: без SDK его импорты не находятся.
- `electron.vite.config.ts`: `renderer.publicDir: resolve(__dirname, 'vendor/cubism/public')`. Нет папки — Vite её пропускает.
- `BUILD_SOURCES` += `'vendor/cubism/public'`: после подготовки SDK ярлык «Mochi (dev)» пересоберёт программу.
- `electron-builder.yml`: `extraResources` += `models/live2d/mochi` → `models/live2d/mochi`, `vendor/cubism/licenses` → `licenses/live2d`; `nsis.license: build/license.txt` (текст `LICENSE`, затем абзац: Live2D Cubism Core и Framework принадлежат Live2D Inc., не под MIT, их условия лежат в `resources\licenses\live2d`; модель Mochi не под MIT).

- [ ] **Step 1: Тесты.**

```ts
pickSdkZip(['CubismSdkForNative-5-r.5.zip', 'CubismSdkForWeb-5-r.4.zip', 'CubismSdkForWeb-5-r.5.zip', 'CubismSdkForWeb-5-r.5 (1).zip.part']) -> 'CubismSdkForWeb-5-r.5.zip'
pickSdkZip([]) -> null
planSdkFiles находит части при любой верхней папке; без Core/live2dcubismcore.min.js бросает 'not the Cubism SDK for Web'
newestMtime с несуществующей папкой vendor -> как без неё
checkReleaseFiles: нет модели, ядра, библиотеки, папки licenses или build/license.txt без слова 'Live2D' -> по одной понятной строке
```

- [ ] **Step 2: Прогнать.** Ожидается FAIL.
- [ ] **Step 3: Реализация.**
- [ ] **Step 4: Прогнать** весь набор и `npm.cmd run build` **без** `vendor/`. Ожидается PASS, сборка проходит, `out/renderer/cubism` нет.
- [ ] **Step 5: Коммит** `feat: the Cubism SDK is prepared from the user's own download`.
- [ ] **Step 6: Настоящий SDK.** Проверить `CubismSdkForWeb-*.zip` в «Загрузках». Нет — попросить пользователя скачать и остановиться здесь. Есть — `npm.cmd run setup:cubism`, распаковать `work/Mochi-live2d.zip` в `models/live2d/mochi/`, `npm.cmd run build`. Ожидается: `out/renderer/cubism/` с двумя файлами, `git ls-files vendor models/live2d` пусто.
- [ ] **Step 7: CSP.** Найти в `live2dcubismcore.min.js` слова `WebAssembly`, `eval(`, `new Function`. Ничего — `index.html` не менять. Только `WebAssembly` — добавить в CSP оверлея `script-src 'self' 'wasm-unsafe-eval'`. `eval`/`new Function` в рабочем коде — остановиться и записать решение: `'unsafe-eval'` не добавлять.
- [ ] **Step 8: Лицензия.** Прочитать `LICENSE.md` ядра и библиотеки и `RedistributableFiles.txt` из архива, сверить с разделом 6 дизайна (отдельный договор на Framework, оформление освобождения) и записать вывод в `docs/plans/2026-12-22-stage-10-decisions.md` своими словами, без копирования текста. Коммит, если что-то изменилось.

### Task 9: Рисованный облик в окне Mochi

**Files:**
- Create: `src/renderer/src/live2d/cubism-runtime.ts`, `src/renderer/src/live2d/cubism-view.ts`, `src/renderer/src/live2d/live2d-avatar.ts`, `src/renderer/src/live2d/rig.ts`
- Modify: `src/renderer/src/main.ts`
- Test: `live2d/rig.test.ts`

**Interfaces:**
- Consumes: всё из Task 3–7; глобальные `Live2DCubismCore` и `MochiCubism` (Task 8).
- Produces:

```ts
// rig.ts (чистый): разбирает присланные файлы
export interface ModelFiles { moc: Uint8Array; texture: Uint8Array; physics: Uint8Array; clips: MochiRig['clips']; faces: MochiRig['faces']; physicsOutputs: ReadonlySet<string> }
export function readRig(files: Record<string, Uint8Array>): ModelFiles; // бросает Error с именем недостающего файла

// cubism-runtime.ts: типы только того, что используется из SDK, и загрузка двух скриптов
export function loadCubism(): Promise<CubismRuntime>;

// cubism-view.ts
export interface CubismView {
  readonly params: ReadonlyMap<string, ParamRange>;
  draw(frame: MixedFrame, dtSec: number): void;
  readAlpha(clientX: number, clientY: number): number;
  resize(): void;
}
export function createCubismView(canvas: HTMLCanvasElement, runtime: CubismRuntime, model: ModelFiles): Promise<CubismView>;

// live2d-avatar.ts
export function loadLive2dAvatar(canvas: HTMLCanvasElement, files: Record<string, Uint8Array>): Promise<LoadedAvatar>;
```

**Порядок вызовов SDK** (известен по рабочей странице просмотра для 5-r.5):
1. `CubismFramework.startUp(option)`, затем `initialize(память)`, память = 3 × размер moc + 64 МБ, вверх до 16 МБ.
2. `CubismUserModel.loadModel(moc, true)`; `getModel()` пуст — ошибка `the model file does not open`.
3. `loadPhysics(buffer, length)`.
4. Контекст `webgl2` (`alpha`, `premultipliedAlpha`, `antialias`, `preserveDrawingBuffer` = true).
5. `createRenderer(w, h)`, `getRenderer().startUp(gl)`, `setIsPremultipliedAlpha(true)`, `useHighPrecisionMask(true)`, `bindTexture(0, …)`: текстура с `UNPACK_PREMULTIPLY_ALPHA_WEBGL`, мипмапами и `LINEAR_MIPMAP_LINEAR`.
6. `loadShaders(prefix)`: библиотека просит шейдеры через `fetch`, а страница из файла этого не умеет. На время загрузки `window.fetch` подменяется: адреса с нашим префиксом получают текст из `MochiCubism.shaders`, остальные идут как раньше. После загрузки подмена снимается.
7. Кадр: записать все `values` по индексам → `physics.evaluate(model, dt)` → прибавить `tail` к значениям физики в пределах ±1 → `model.update()` → очистить прозрачным → матрица из `placeFigure` → `setRenderState(null, [0, 0, w, h])` → `drawModel(prefix)`.

Холст: `clientWidth × devicePixelRatio`; `readAlpha` — как в `scene/stage.ts`. При `webglcontextlost` — `location.reload()` через 1 с. Кадры — `requestAnimationFrame` через `FrameGate(60)`.

Ошибка загрузки рисованной: `Can't load model: <причина>\nRight-click → Settings… to switch to 3D`.

- [ ] **Step 1: Тест** `rig.test.ts` на крошечных файлах: находит два цикла по `Type` `L` и `S`, четыре жеста по `GESTURES[id].file`, лица из `FACE_OF`, выходы физики из `Mochi.physics3.json`; нет `motions/think.motion3.json` — ошибка с этим именем; BOM в начале JSON не мешает.
- [ ] **Step 2: Прогнать** `npx.cmd vitest run src/renderer/src/live2d/rig.test.ts`. Ожидается FAIL.
- [ ] **Step 3: Реализация** четырёх файлов и ветки `kind: 'live2d'` в `main.ts`.
- [ ] **Step 4: Прогнать** весь набор, typecheck и build — с `vendor/` и без него (на время проверки переименовать `vendor` в `vendor.off` и вернуть). Ожидается PASS в обоих случаях.
- [ ] **Step 5: Коммит** `feat: the drawn Mochi in the overlay`.

### Task 10: Проверка картинки в невидимом окне и подгонка

**Files:**
- Create: `scripts/live2d-check/run.ts`, `scripts/live2d-check/main.cjs`, `scripts/live2d-check/page.html`, `scripts/live2d-check/page.ts`
- Modify: `package.json` (скрипт `check:live2d`), `tsconfig.node.json` и `tsconfig.web.json` (`page.ts` — код страницы, его проверяет web-конфигурация); таблицы значений в `src/renderer/src/live2d/pose.ts`, `gestures.ts`, `face.ts` по итогам

**Как работает:** `run.ts` собирает `page.ts` через Vite в `work/live2d-check/` и запускает Electron с `main.cjs`. Окно 400×600 создаётся с `show: false` и не показывается; `userData` — внутри `work/live2d-check/`, чтобы не трогать данные Mochi. Страница грузит настоящий облик, крутит кадры сама с шагом 1/60 с (без `requestAnimationFrame`) и отдаёт PNG. Весь прогон не дольше минуты.

**Кадры:** 7 эмоций через 1,5 с; 7 поз ушей крупно; 6 режимов хвоста в крайних точках; курсор в 8 сторон и точно над головой; слушает; гладят; первый и второй тычок (0,1 и 1,5 с); дремота; потягивание; `wave` в 8 моментах; `think` в 6 моментах и на 10-й секунде удержания; `sulk` и `puff` в 5 моментах; рот 0, 0,4 и 0,8 на трёх лицах.

- [ ] **Step 1: Написать проверку.** Она сама останавливается с ошибкой, если:
  - у края окна (2 px слева, справа, сверху) в любом кадре альфа больше 16;
  - верх ушей не на 150 ± 4 px или подошвы не на 547 ± 4 px в покое;
  - `readAlpha` в центре `headRegion()` не 255 или в углу окна не 0;
  - в консоли есть ошибки.
  - Печатает: загрузка в мс, среднее и худшее время кадра за 600 кадров вместе с `gl.finish()`, память страницы.
- [ ] **Step 2: Прогнать** `npm.cmd run check:live2d` при масштабе 1 и 1,5 (`--force-device-scale-factor`). Ожидается: `live2d check: ok`, среднее ≤ 4 мс, загрузка ≤ 3 с. Не уложились — найти причину и записать решение в `…-decisions.md`.
- [ ] **Step 3: Посмотреть листы глазами.** По пунктам: лицо соответствует эмоции; румянец и взгляд в сторону при смущении; уши и хвост различимы по настроению; кисть и рукав целы в каждом моменте `wave` и `think`; рука у подбородка стоит спокойно; ничего не обрезано; рядом с 3D-Mochi того же роста. Поправить значения в таблицах, повторить Step 2.
- [ ] **Step 4: Сделать ролик** `work/live2d-check/reel.mp4` (покой, взгляд, настроения, думает, машет, тычки, дремота; до минуты) и показать пользователю вместе с листом.
- [ ] **Step 5: Коммит** `test: an off-screen picture check for the drawn body` (картинки и ролик в `work/`, не в git).

### Task 11: Документы и передача на живую проверку

**Files:**
- Modify: `README.md`, `README.ru.md`, `docs/release-checklist.md`, `docs/plans/2026-12-11-stage-3-4-notes.md`, `THIRD_PARTY_NOTICES.md`
- Create/Modify: `docs/plans/2026-12-22-stage-10-decisions.md`

- [ ] **Step 1: README** (оба языка): два облика и где их переключить; сборка из исходников без Live2D даёт только 3D, а `npm.cmd run setup:cubism` добавляет рисованную из SDK, который человек скачал сам; модель Mochi и части Live2D не под MIT.
- [ ] **Step 2: Чек-лист выпуска:** подготовить SDK; `git ls-files vendor models/live2d` пусто; история без файлов Live2D (`git log --all --stat -- vendor models/live2d` пусто); открытые вопросы лицензии из Task 8, Шаг 8 закрыты; `npm.cmd run check:live2d` проходит; в песочнице проверить оба облика.
- [ ] **Step 3: Заметки:** что не вошло (жесты рук во время речи, чужие Live2D-модели, взгляд вверх головой) и отложенные мелочи.
- [ ] **Step 4: Полная проверка** из Global Constraints и `git diff main --stat`: нет `config/settings.json`, `vendor`, `models`, `work`.
- [ ] **Step 5: Коммит** `docs: the two looks of Mochi`.
- [ ] **Step 6: Живая проверка пользователем.** Дать короткий список: запустить «Mochi (dev)», в настройках выбрать Drawn, проверить взгляд, поглаживание, тычки, перетаскивание, двойной клик, разговор и руку у подбородка, дремоту, потом вернуться на 3D и убедиться, что всё как раньше. Слияние в `main` — по его «да».
