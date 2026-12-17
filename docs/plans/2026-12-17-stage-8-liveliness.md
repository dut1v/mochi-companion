# Neko Companion: этап 8 («Живость»). План реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mochi сама делает мелкие движения, а ушки, хвост и руки показывают её настроение. На поглаживание и тычок она всегда реагирует телом и иногда словами. Поведение отделено от тела VRM, чтобы его потом подхватило Live2D-тело.

**Architecture:**
- **Поведение** живёт в `src/renderer/src/behavior/`, это чистый TypeScript без three.js. Сюда входят расписание мелких движений, распознавание жестов мыши и реакции. На каждый кадр поведение выдаёт «намерение тела» (`BodyIntent`), а при касании отправляет сообщение.
- **Тело VRM** состоит из `src/renderer/src/scene/vrm-body.ts`, `cat-parts.ts`, `head-region.ts` и `arm-poses.ts`. Оно переводит намерение в повороты костей (корпус, руки, пальцы, основания ушей) и силы пружин ушей и хвоста и сообщает, где на экране голова. Live2D позже реализует тот же интерфейс `Body`.
- **Порядок кадра:** `behavior.update` → `life.update` (с веками из намерения) → `body.apply` → `chat.setFaceOverride` → `chat.update` → `vrm.update`.
- **Слова на касание:**
  - renderer отправляет `overlay:touch`;
  - в main `TouchWords` проверяет свою паузу по болтливости и запреты;
  - говорит существующий `EventSpeaker`: словами модели или готовой строкой из `config/event-lines.json`.

**Tech Stack:** Electron 45, three.js, `@pixiv/three-vrm` 3.6.1 (`vrm.springBoneManager.joints`, `joint.bone`, `joint.settings.gravityDir/gravityPower`), TypeScript, vitest. Новых зависимостей нет.

**Spec:** `docs/2026-12-17-liveliness-design.md` (утверждён пользователем). Основа: `docs/2026-12-11-design.md`, раздел 7.1.

**Место:** ветка `stage-8` от `main` (cac6776), дизайн уже на ней (c169c84, 416c9b9). Работа идёт в самом репозитории, без worktree.

## Решения этого плана (принял Claude, пользователь может поправить)

- **Пороги жестов:**
  - поглаживание: 3 смены направления за 1,5 с, каждая не меньше 10 px, реакция не раньше 0,7 с от начала, конец через 1 с без движения над головой;
  - тычок: кнопка отпущена за 300 мс, сдвиг не больше 5 px в экранных координатах, ожидание двойного клика 500 мс (стандарт Windows).
- **Реакция на тычки за последнюю минуту:**

  | Тычок | Лицо | Длительность | Сила вздрагивания |
  |---|---|---|---|
  | 1-й | удивлённое | 1,5 с | 0,5 |
  | 2-й | сердитое | 2 с | 0,75 |
  | 3-й и дальше | сердитое | 3 с | 1 |

- **Занятость.** Пока она занята (открыт ввод, слушает или видно облачко), renderer не отправляет касания в main. Тело при этом реагирует. Остальные запреты проверяет main.
- **Пауза для слов** резервируется в момент решения «говорить», поэтому два быстрых касания не дают двух реплик.
- **Новые виды событий `pet` / `poke`** добавлены в `PcEvent`, чтобы `EventSpeaker` и `config/event-lines.json` работали без изменений. Директор их никогда не видит, в `KIND_COOLDOWN_MS` для них стоит 0 с комментарием.
- **Уши.** Если у уха есть своя кость основания вне пружины, она поворачивается. Если нет, ухо двигается силой пружины, как хвост.
- **Руки** (решение пользователя «позы по настроению»):
  - пять поз: `rest`, `crossed` (скрещены), `clasped` (сцеплены перед собой), `droop` (плечи опущены), `guard` (к груди);
  - пальцы всегда чуть согнуты;
  - лёгкое покачивание в такт дыханию живёт в `life.ts`, рядом с самим дыханием;
  - углы поз — стартовые значения, их подбираем на живой проверке, чтобы руки не проходили сквозь тело.
- **Не в этом плане:** VRMA (подход 3 дизайна), Live2D, жесты руками во время речи, новые настройки. Это переезжает в заметки (Task 9).

## Global Constraints

- **Окружение.**
  - Корень `C:\Users\dut1v\Documents\claude works\neko-companion` (в пути есть пробел), ветка `stage-8`.
  - Windows 11, PowerShell 5.1: `&&` нет, звать `npm.cmd` / `npx.cmd`; в каждом вызове PowerShell обновлять PATH из Machine+User.
- **Файлы.**
  - Не-ASCII писать только инструментами Write/Edit, UTF-8 без BOM.
  - В рабочей копии `config/settings.json` изменён пользователем (там его имя). Не коммитить, не откатывать, не трогать. `git add` только своих файлов.
  - `models/mochi.vrm` — только читать.
- **Коммиты.**
  - Автор — локальная идентичность «Neko Companion Dev» `<neko-dev@localhost>`, её не менять.
  - Сообщение заканчивается пустой строкой и `Co-Authored-By:` с моделью, которая писала.
  - Почту пользователя никуда не писать.
- **Проверки в конце каждой задачи** — все зелёные:
  - `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run test:helper`;
  - в `out/main/index.js` остаётся `require("koffi")`;
  - `out/preload/index.js` и `out/preload/settings.js` подключают только `"electron"`.
- **Не запускать.** Приложение Mochi не запускать: им пользуется пользователь. Живую проверку делает он.
- **Слой поведения.** Файлы в `src/renderer/src/behavior/` не импортируют `three`, `@pixiv/*` и не трогают `window` и `document`. Проверка: `grep -rE "from 'three'|@pixiv|window\.|document\." src/renderer/src/behavior` ничего не находит, кроме тестов.
- **Кто чем владеет в кадре.**
  - Веса эмоций и губы (`aa`) пишет только чат-контроллер, `blink` пишет только `life.ts`.
  - Тело VRM выражения не трогает.
  - `life.ts` каждый кадр задаёт целиком только эти составляющие: `leftUpperArm.z`, `rightUpperArm.z`, `leftLowerArm.z`, `rightLowerArm.z`, `spine.x`, `head.x`, `head.y`. К ним тело прибавляет своё смещение.
  - Все остальные кости и составляющие, которые трогает тело (`hips`, плечи, `x`/`y` рук, кисти, пальцы, основания ушей), оно при создании запоминает в исходном виде и каждый кадр пишет как «исходное + смещение».
  - Так тело ничего не копит между кадрами. Это закрепляет тест «apply не накапливает» (Task 7).
  - Суставы пружин тело не поворачивает напрямую, а меняет их `settings`: от исходных значений, без накопления.
- **Кадр окна.** Камера `scene/stage.ts`: fov 30, позиция (0, 0.95, 4.3). Руки и хвост не выходят за кадр 400×600.
- **Мышь.** Перетаскивание, двойной клик, правый клик и пропуск кликов сквозь окно работают как раньше. Поглаживание не вызывает `setInteractive`.
- **Лог.** Пишутся только вид касания, место, счётчик и решение, без текста реплик. Формат: `[touch] poke head 2: cooldown`, `[touch] pet: speak`.
- **Время и случайность подменяемые** (`now`, `random`), как в планах 3–5.
- **Тексты.** Заметки для модели и готовые строки на английском, строки в её тоне.

## Review Focus

1. **Двойной клик** по ней открывает поле ввода и не даёт тычка: ни вздрагивания, ни слов. Тест в Task 3.
2. **Перетаскивание окна.** Окно едет за мышью, поэтому в координатах окна мышь почти стоит на месте. Тычком это не считается, потому что сравниваются экранные координаты. Тест в Task 3.
3. **Модель без ушей и хвоста** (например, пример VRM) грузится и двигается без ошибок. Тест в Task 5.
4. **Серия тычков и тычок во время её речи.** На серию приходит одна реплика за паузу, а речь не перебивается. Тесты в Task 4 (нет сообщения, пока она занята) и Task 8 (пауза, занятость).
5. **«Помолчи час», выключенные комментарии и показ поверх игры:** тело реагирует, слов нет. Тест в Task 8.

---

### Task 1: Намерение тела и настроение

**Files:**
- Create: `src/renderer/src/behavior/body-intent.ts`
- Create: `src/renderer/src/behavior/mood.ts`
- Test: `src/renderer/src/behavior/mood.test.ts`

**Interfaces:**
- Consumes: `Emotion` из `src/shared/types.ts`.
- Produces (`body-intent.ts`):

```ts
export type EarPose = 'rest' | 'up' | 'forward' | 'back' | 'side' | 'droop' | 'soft';
export type TailMode = 'sway' | 'wag' | 'lash' | 'swish' | 'still' | 'limp';
export type ArmPose = 'rest' | 'crossed' | 'clasped' | 'droop' | 'guard';
export type BodyAction =
  | { kind: 'ear-twitch'; side: 'left' | 'right' }
  | { kind: 'tail-flick' }
  | { kind: 'shift' }
  | { kind: 'glance'; dir: -1 | 1 }
  | { kind: 'stretch' }
  | { kind: 'flinch'; strength: number };
export const ACTION_MS: Record<BodyAction['kind'], number>; // ear-twitch 400, tail-flick 600, shift 1500, glance 1800, stretch 3000, flinch 300
export interface BodyIntent {
  ears: EarPose;
  tail: TailMode;
  arms: ArmPose;
  /** One-shots that start this frame; the body plays each for ACTION_MS[kind]. */
  actions: BodyAction[];
  /** Face shown instead of the reply's emotion; null = the chat decides. */
  face: Emotion | null;
  /** Minimum eyelid closure 0..1 (petting 0.5, stretch 0.8). */
  eyelids: number;
  /** Eyes forced open over dozing (poked while dozing). */
  eyesOpen: boolean;
}
export interface ScreenCircle { x: number; y: number; r: number } // client px
export interface Body {
  /** Where the head is on screen (client px), or null if unknown. */
  headRegion(): ScreenCircle | null;
  /** Plays the intent. Call after life.update and before vrm.update. */
  apply(intent: BodyIntent, dtSec: number): void;
}
```

- Produces (`mood.ts`):

```ts
export interface MoodInput {
  emotion: Emotion; listening: boolean; dozing: boolean; petting: boolean;
  /** A poke reaction is playing. */
  poked: boolean;
  /** That reaction is angry (2nd poke or more within a minute). */
  angry: boolean;
}
export function earsFor(m: MoodInput): EarPose;
export function tailFor(m: MoodInput): TailMode;
export function armsFor(m: MoodInput): ArmPose;
```

Приоритеты:
- **Уши:** poked → `back`, petting → `soft`, listening → `forward`, dozing → `droop`, иначе по эмоции.
- **Хвост:** poked → `lash`, petting → `swish`, dozing → `limp`, иначе по эмоции. Слушание хвост не меняет.
- **Руки:** poked → `crossed`, если `angry`, иначе `guard`; petting → `clasped`; dozing → `rest`; иначе по эмоции: annoyed → `crossed`, embarrassed → `clasped`, sad → `droop`, остальные → `rest`. Слушание руки не меняет.

- [ ] **Step 1: Write the failing test** `mood.test.ts`

```ts
const base = { emotion: 'neutral', listening: false, dozing: false, petting: false, poked: false, angry: false } as const;
it('maps each emotion to ears and tail', () => {
  const cases: [Emotion, EarPose, TailMode][] = [
    ['neutral', 'rest', 'sway'], ['happy', 'up', 'wag'], ['annoyed', 'back', 'lash'],
    ['embarrassed', 'side', 'swish'], ['sad', 'droop', 'still'], ['surprised', 'up', 'still'], ['sleepy', 'droop', 'limp'],
  ];
  for (const [emotion, ears, tail] of cases) {
    expect(earsFor({ ...base, emotion })).toBe(ears);
    expect(tailFor({ ...base, emotion })).toBe(tail);
  }
});
it('listening perks the ears forward and leaves the tail to the emotion', () => {
  const m = { ...base, emotion: 'happy' as const, listening: true };
  expect(earsFor(m)).toBe('forward');
  expect(tailFor(m)).toBe('wag');
});
it('dozing droops the ears and lays the tail down', () => {
  const m = { ...base, emotion: 'happy' as const, dozing: true };
  expect([earsFor(m), tailFor(m)]).toEqual(['droop', 'limp']);
});
it('petting wins over listening and dozing', () => {
  const m = { ...base, listening: true, dozing: true, petting: true };
  expect([earsFor(m), tailFor(m)]).toEqual(['soft', 'swish']);
});
it('a poke wins over everything', () => {
  const m = { ...base, emotion: 'happy' as const, listening: true, petting: true, poked: true };
  expect([earsFor(m), tailFor(m)]).toEqual(['back', 'lash']);
});
it('maps emotions to arm poses', () => {
  const cases: [Emotion, ArmPose][] = [
    ['neutral', 'rest'], ['happy', 'rest'], ['annoyed', 'crossed'], ['embarrassed', 'clasped'],
    ['sad', 'droop'], ['surprised', 'rest'], ['sleepy', 'rest'],
  ];
  for (const [emotion, arms] of cases) expect(armsFor({ ...base, emotion })).toBe(arms);
  expect(armsFor({ ...base, emotion: 'annoyed', listening: true })).toBe('crossed');
});
it('arms: a first poke guards, an angry poke crosses, petting clasps, dozing rests', () => {
  expect(armsFor({ ...base, emotion: 'sad', poked: true })).toBe('guard');
  expect(armsFor({ ...base, poked: true, angry: true, petting: true })).toBe('crossed');
  expect(armsFor({ ...base, emotion: 'annoyed', petting: true })).toBe('clasped');
  expect(armsFor({ ...base, emotion: 'annoyed', dozing: true })).toBe('rest');
});
it('pins the action lengths', () => {
  expect(ACTION_MS).toEqual({ 'ear-twitch': 400, 'tail-flick': 600, shift: 1500, glance: 1800, stretch: 3000, flinch: 300 });
});
```

- [ ] **Step 2: Run it to see it fail.** `npx.cmd vitest run src/renderer/src/behavior/mood.test.ts`. Expected: FAIL, the modules don't exist.
- [ ] **Step 3: Implement `body-intent.ts` and `mood.ts`** as given in Interfaces (`earsFor`, `tailFor`, `armsFor`).
- [ ] **Step 4: Run the test.** Expected: PASS. Then the end-of-task checks, including the behavior-layer grep.
- [ ] **Step 5: Commit** `feat: body intent and mood for ears, tail and arms`

---

### Task 2: Мелкие движения сами по себе

**Files:**
- Create: `src/renderer/src/behavior/idle-scheduler.ts`
- Test: `src/renderer/src/behavior/idle-scheduler.test.ts`

**Interfaces:**
- Consumes: `BodyAction` (Task 1).
- Produces:

```ts
export const IDLE_MIN_MS = 20_000, IDLE_MAX_MS = 60_000;
export const DOZE_IDLE_MIN_MS = 60_000, DOZE_IDLE_MAX_MS = 180_000;
export const STRETCH_MIN_MS = 600_000, STRETCH_MAX_MS = 1_200_000;
export const SMALL_ACTIONS = ['ear-twitch', 'tail-flick', 'shift', 'glance'] as const;
export interface IdleContext {
  dozing: boolean;
  /** Talking or listening: no stretch. */
  engaged: boolean;
  /** A touch reaction is playing: nothing new starts. */
  reacting: boolean;
}
export class IdleScheduler {
  constructor(random?: () => number); // default Math.random
  update(dtMs: number, c: IdleContext): BodyAction | null;
}
```

Правила (порядок вызовов `random` закреплён тестами):
- В конструкторе первая случайная величина задаёт интервал до мелкого движения, вторая — до потягивания: `MIN + r * (MAX - MIN)`.
- Мелкое движение срабатывает, когда истёк его интервал:
  1. первая случайная величина выбирает вид: `SMALL_ACTIONS[Math.floor(r * 4)]`;
  2. для `ear-twitch` и `glance` следующая выбирает сторону: `r < 0.5` → `left` или `-1`;
  3. последняя задаёт новый интервал.
- **Во время дремоты** возможен только `ear-twitch` с интервалами `DOZE_IDLE_*`. Вид при этом не разыгрывается, только сторона и интервал.
- **Потягивание** срабатывает, когда истёк его интервал и нет ни `dozing`, ни `engaged`, ни `reacting`. Если нельзя, оно ждёт первого кадра, когда можно, и не теряется. После срабатывания одна случайная величина задаёт новый интервал.
- **Потягивание и мелкое движение в одном кадре:** выигрывает потягивание. Мелкое тогда получает новый интервал, как будто сработало.
- **Во время реакции на касание** ничего не срабатывает. Подошедшее за это время мелкое движение пропускается, и для него берётся новый интервал.

- [ ] **Step 1: Write the failing tests.** Use a fake `random` that returns values from a queue.

```ts
const seq = (...v: number[]) => () => { const x = v.shift(); if (x === undefined) throw new Error('random drained'); return x; };
const free = { dozing: false, engaged: false, reacting: false };
it('fires the first small action after its interval', () => {
  const s = new IdleScheduler(seq(0, 0.5, /*kind*/ 0.3, /*next*/ 0));  // small 20 s, stretch 15 min; kind = tail-flick
  expect(s.update(19_999, free)).toBeNull();
  expect(s.update(1, free)).toEqual({ kind: 'tail-flick' });
  expect(s.update(19_999, free)).toBeNull();
});
it('picks the side of an ear twitch and a glance', () => {
  const s = new IdleScheduler(seq(0, 0.5, 0, 0.2, 0, 0.9, 0.8, 0));
  expect(s.update(20_000, free)).toEqual({ kind: 'ear-twitch', side: 'left' });
  expect(s.update(20_000, free)).toEqual({ kind: 'glance', dir: 1 });
});
it('only twitches an ear while dozing, 60–180 s apart', () => {
  const s = new IdleScheduler(seq(0, 0.5, /*side*/ 0.7, /*next*/ 1));
  const dozing = { ...free, dozing: true };
  expect(s.update(20_000, dozing)).toEqual({ kind: 'ear-twitch', side: 'right' });
  expect(s.update(179_999, dozing)).toBeNull();
});
it('stretches once free and waits while engaged', () => {
  const s = new IdleScheduler(seq(1, 0, /*small kind*/ 0, 0, 1, /*stretch next*/ 0));  // small 60 s, stretch 10 min
  expect(s.update(600_000, { ...free, engaged: true })).toEqual({ kind: 'ear-twitch', side: 'left' });
  expect(s.update(1_000, { ...free, engaged: true })).toBeNull();
  expect(s.update(1, free)).toEqual({ kind: 'stretch' });
});
it('starts nothing during a touch reaction', () => {
  const s = new IdleScheduler(seq(0, 0.5, /*skipped: next*/ 0));
  expect(s.update(20_000, { ...free, reacting: true })).toBeNull();
  expect(s.update(19_999, free)).toBeNull();
});
```

- [ ] **Step 2: Run it to see it fail.** `npx.cmd vitest run src/renderer/src/behavior/idle-scheduler.test.ts`
- [ ] **Step 3: Implement `IdleScheduler`** by the rules above.
- [ ] **Step 4: Run the test.** Expected: PASS. Then the end-of-task checks.
- [ ] **Step 5: Commit** `feat: idle moves on their own`

---

### Task 3: Жесты: поглаживание и тычок

**Files:**
- Create: `src/renderer/src/behavior/gestures.ts`
- Test: `src/renderer/src/behavior/gestures.test.ts`

**Interfaces:**
- Produces:

```ts
export const PET_REVERSALS = 3, PET_WINDOW_MS = 1500, PET_MIN_MS = 700, PET_MIN_SEGMENT_PX = 10, PET_END_MS = 1000;
export class PetDetector {
  /** A mouse move with no button pressed. `overHead` = inside the head circle. Client px. */
  move(x: number, y: number, t: number, overHead: boolean): void;
  /** 'start' once per session; 'end' PET_END_MS after the last move over the head. */
  update(t: number): 'start' | 'end' | null;
  readonly petting: boolean;
}
export const POKE_MAX_PRESS_MS = 300, POKE_MAX_MOVE_PX = 5, POKE_DBLCLICK_WAIT_MS = 500;
export type Where = 'head' | 'body';
export class PokeDetector {
  down(screenX: number, screenY: number, t: number, where: Where): void;
  move(screenX: number, screenY: number): void;
  up(screenX: number, screenY: number, t: number): void;
  doubleClick(): void;
  /** The poke, once the double-click wait has passed without a second click. */
  update(t: number): { where: Where } | null;
}
```

Правила поглаживания:
- **Штрих** — непрерывная серия движений над головой. Движение вне головы обрывает серию.
- **Смена направления** — смена знака горизонтального движения. Засчитывается, если отрезок до неё прошёл по горизонтали не меньше `PET_MIN_SEGMENT_PX`.
- **`'start'`** наступает, когда за последние `PET_WINDOW_MS` набралось не меньше `PET_REVERSALS` смен направления и с начала серии прошло не меньше `PET_MIN_MS`.
- **Сессия** длится до `'end'`. Повторного `'start'` внутри сессии нет.

Правила тычка:
- **Отсчёт от `down`.** Тычок засчитывается, если `up` пришёл не позже `POKE_MAX_PRESS_MS` после `down`.
- **Сдвиг.** Максимальное удаление от точки `down` по `move` и `up` не больше `POKE_MAX_MOVE_PX` (экранные координаты).
- **Ожидание.** Тычок выдаётся в `update`, когда после `up` прошло `POKE_DBLCLICK_WAIT_MS`.
- **Отмена.** Второй `down` или `doubleClick()`, пока тычок ждёт, отменяют его.

- [ ] **Step 1: Write the failing tests**

```ts
it('three strokes back and forth over the head start petting after 0.7 s', () => {
  const p = new PetDetector();
  [[100, 0], [130, 250], [100, 500], [130, 750], [100, 1000]].forEach(([x, t]) => p.move(x, 50, t, true));
  expect(p.update(1000)).toBe('start');
  expect(p.update(1001)).toBeNull();
  expect(p.petting).toBe(true);
});
it('small or slow moves are not petting', () => {
  const small = new PetDetector();
  [[100, 0], [103, 250], [100, 500], [103, 750], [100, 1000]].forEach(([x, t]) => small.move(x, 50, t, true));
  expect(small.update(1000)).toBeNull();
  const slow = new PetDetector();
  [[100, 0], [130, 1000], [100, 2000], [130, 3000], [100, 4000]].forEach(([x, t]) => slow.move(x, 50, t, true));
  expect(slow.update(4000)).toBeNull();
});
it('moves outside the head do not count', () => {
  const p = new PetDetector();
  [[100, 0], [130, 250], [100, 500], [130, 750], [100, 1000]].forEach(([x, t]) => p.move(x, 50, t, false));
  expect(p.update(1000)).toBeNull();
});
it('ends 1 s after the last move over the head, and can start again', () => {
  const p = new PetDetector();
  const strokes = (t0: number) => [[100, 0], [130, 250], [100, 500], [130, 750], [100, 1000]].forEach(([x, t]) => p.move(x, 50, t0 + t, true));
  strokes(0);
  expect(p.update(1000)).toBe('start');
  expect(p.update(1999)).toBeNull();
  expect(p.update(2000)).toBe('end');
  expect(p.petting).toBe(false);
  strokes(5000);
  expect(p.update(6000)).toBe('start');
});
it('a short click without moving is a poke after the double-click wait', () => {
  const k = new PokeDetector();
  k.down(500, 500, 0, 'head');
  k.up(501, 500, 120);
  expect(k.update(619)).toBeNull();
  expect(k.update(620)).toEqual({ where: 'head' });
  expect(k.update(700)).toBeNull();
});
it('a double-click is not a poke', () => {   // Review Focus 1
  const a = new PokeDetector();
  a.down(500, 500, 0, 'body'); a.up(500, 500, 80); a.down(500, 500, 200, 'body'); a.up(500, 500, 280); a.doubleClick();
  expect(a.update(2000)).toBeNull();
  const b = new PokeDetector();
  b.down(500, 500, 0, 'body'); b.up(500, 500, 80); b.doubleClick();
  expect(b.update(2000)).toBeNull();
});
it('dragging the window is not a poke even though the window follows the mouse', () => {   // Review Focus 2
  const k = new PokeDetector();
  k.down(500, 500, 0, 'body');
  k.move(530, 500);
  k.up(530, 500, 200);
  expect(k.update(2000)).toBeNull();
});
it('a long press is not a poke; jitter within 5 px is', () => {
  const long = new PokeDetector();
  long.down(500, 500, 0, 'body'); long.up(500, 500, 301);
  expect(long.update(2000)).toBeNull();
  const jitter = new PokeDetector();
  jitter.down(500, 500, 0, 'body'); jitter.move(504, 503); jitter.up(503, 503, 100);
  expect(jitter.update(600)).toEqual({ where: 'body' });
});
```

- [ ] **Step 2: Run it to see it fail.** `npx.cmd vitest run src/renderer/src/behavior/gestures.test.ts`
- [ ] **Step 3: Implement `PetDetector` and `PokeDetector`** by the rules above.
- [ ] **Step 4: Run the test.** Expected: PASS. Then the end-of-task checks.
- [ ] **Step 5: Commit** `feat: recognize petting and poking`

---

### Task 4: Поведение целиком

**Files:**
- Create: `src/renderer/src/behavior/behavior.ts`
- Modify: `src/shared/types.ts` (тип `TouchReport`)
- Test: `src/renderer/src/behavior/behavior.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:

```ts
// src/shared/types.ts
export type TouchReport = { kind: 'pet' } | { kind: 'poke'; where: 'head' | 'body'; count: number };

// behavior.ts
export interface PointerSample { clientX: number; clientY: number; screenX: number; screenY: number; buttons: number }
export interface BehaviorState {
  emotion: Emotion; listening: boolean; talking: boolean; dozing: boolean;
  /** Input open, listening or bubble on screen: touches get no words, so none are reported. */
  busy: boolean;
}
export interface BehaviorDeps { now(): number; random?: () => number; onTouch(t: TouchReport): void }
export const POKE_COUNT_WINDOW_MS = 60_000;
export const PET_EYELIDS = 0.5, STRETCH_EYELIDS = 0.8;
export function pokeReaction(count: number): { face: Emotion; ms: number; strength: number };
// 1 -> surprised 1500 0.5; 2 -> annoyed 2000 0.75; >=3 -> annoyed 3000 1
export class Behavior {
  constructor(deps: BehaviorDeps);
  /** Every mouse move over the window (drag included). */
  pointerMove(p: PointerSample, head: ScreenCircle | null): void;
  /** A left press on the model's opaque pixels. */
  pointerDown(p: PointerSample, head: ScreenCircle | null): void;
  pointerUp(p: PointerSample): void;
  doubleClick(): void;
  update(dtMs: number, s: BehaviorState): BodyIntent;
}
```

Правила:
- **Мышь.**
  - `pointerMove` передаёт экранную точку в `PokeDetector.move`. Если `buttons === 0`, ещё и клиентскую точку в `PetDetector.move`: `overHead` значит, что точка внутри `head`, а без `head` это `false`.
  - `pointerDown` даёт `where`: `head`, если точка внутри круга головы, иначе `body`.
- **Тычок** из `update` детектора:
  - `count` — число тычков за последние `POKE_COUNT_WINDOW_MS`, включая этот. Считается и когда она занята.
  - `pokeReaction(count)` даёт лицо, длительность реакции и силу вздрагивания. В этом же кадре в `actions` попадает `flinch`.
  - `onTouch({ kind: 'poke', where, count })` вызывается, только если `!s.busy`.
- **Поглаживание:** `'start'` → `onTouch({ kind: 'pet' })`, только если `!s.busy`.
- **Лицо** (`face`): пока идёт реакция на тычок, лицо из `pokeReaction`. Иначе при поглаживании `happy`, если она дремлет, и `embarrassed`, если нет. Иначе `null`.
- **Веки.** `eyelids`: при поглаживании `PET_EYELIDS`, пока играет потягивание (`ACTION_MS.stretch` от его начала) `STRETCH_EYELIDS`, иначе 0. `eyesOpen`: `s.dozing` и идёт реакция на тычок.
- **Уши, хвост и руки:** `earsFor`, `tailFor` и `armsFor` с `poked` (идёт реакция на тычок), `angry` (у этой реакции `count >= 2`) и `petting`.
- **Мелкие движения:** `IdleScheduler.update(dtMs, { dozing, engaged: talking || listening, reacting: реакция на тычок || petting })`. Результат добавляется в `actions`.

- [ ] **Step 1: Write the failing tests.** Use a fake clock (`let t = 0; now: () => t`), a fake `random` that keeps idle actions far away (`() => 0.999`), and `onTouch` that collects reports.

```ts
const awake = { emotion: 'neutral', listening: false, talking: false, dozing: false, busy: false } as const;
const at = (x: number, y: number, buttons = 0) => ({ clientX: x, clientY: y, screenX: x + 1000, screenY: y + 500, buttons });
const head = { x: 200, y: 100, r: 40 };
function poke(b: Behavior, clock: { t: number }, where: 'head' | 'body') {
  const p = where === 'head' ? at(200, 100, 1) : at(200, 400, 1);
  b.pointerDown(p, head); clock.t += 100; b.pointerUp({ ...p, buttons: 0 }); clock.t += 500;
}
it('a poke flinches, shows a surprised face and reports it', () => {
  // after poke(...): update -> actions contains { kind: 'flinch', strength: 0.5 }, face 'surprised',
  // ears 'back', tail 'lash', arms 'guard'; reports equal [{ kind: 'poke', where: 'body', count: 1 }]
});
it('the third poke within a minute is angrier; after a minute it counts from one', () => {
  // three pokes 5 s apart -> last report count 3, face 'annoyed', flinch strength 1, arms 'crossed';
  // a poke 61 s after the third -> count 1, face 'surprised', arms 'guard'
});
it('the face returns to the chat after the reaction', () => {
  // one poke; update at +1499 ms -> face 'surprised'; at +1500 ms -> face null, ears 'rest', arms 'rest'
});
it('petting softens the eyes and face and reports once per session', () => {
  // strokes over head (as in Task 3) -> face 'embarrassed', eyelids 0.5, ears 'soft', tail 'swish', arms 'clasped';
  // reports equal [{ kind: 'pet' }] after continued strokes
});
it('the reply emotion poses the arms when nothing else does', () => {
  // emotion 'annoyed' -> arms 'crossed'; emotion 'sad' -> arms 'droop'
});
it('petting while dozing smiles; a poke while dozing opens the eyes', () => {
  // dozing: true -> petting face 'happy'; poke -> eyesOpen true during the reaction, false after
});
it('no touch reports while she is busy, but the body still reacts', () => {   // Review Focus 4
  // busy: true -> poke gives flinch and face, reports stay []; strokes give face 'embarrassed', reports []
});
it('listening perks the ears', () => {
  // listening: true -> ears 'forward'
});
it('idle actions pass through, and a stretch half-closes her eyes', () => {
  // random seq so the first stretch is due at 10 min: update(600_000) -> actions [{ kind: 'stretch' }],
  // eyelids 0.8 until 3000 ms later, then 0
});
```

Заготовки внутри тестов исполнитель дописывает сам. Значения в комментариях — это утверждения теста.

- [ ] **Step 2: Run it to see it fail.** `npx.cmd vitest run src/renderer/src/behavior/behavior.test.ts`
- [ ] **Step 3: Implement `Behavior` and `pokeReaction`; add `TouchReport` to `src/shared/types.ts`.**
- [ ] **Step 4: Run the test.** Expected: PASS. Then the end-of-task checks, including the behavior-layer grep.
- [ ] **Step 5: Commit** `feat: behavior layer for touches and idle moves`

---

### Task 5: Тело VRM: ушки, хвост, голова на экране

**Files:**
- Create: `src/renderer/src/scene/cat-parts.ts`, `src/renderer/src/scene/head-region.ts`, `src/renderer/src/scene/vrm-body.ts`
- Test: `src/renderer/src/scene/cat-parts.test.ts`, `src/renderer/src/scene/head-region.test.ts`, `src/renderer/src/scene/vrm-body.test.ts`

**Interfaces:**
- Consumes: `Body`, `BodyIntent`, `EarPose`, `TailMode`, `ScreenCircle`, `ACTION_MS` (Task 1).
- Produces:

```ts
// cat-parts.ts
export interface SpringJointLike { bone: Object3D; settings: { gravityDir: Vector3; gravityPower: number } }
export interface EarPart {
  side: 'left' | 'right';
  /** The ear's own root bone outside the spring; null -> the ear is moved by spring force. */
  base: Object3D | null;
  /** Root to tip. */
  joints: SpringJointLike[];
}
export interface CatParts { leftEar: EarPart | null; rightEar: EarPart | null; tail: SpringJointLike[] }
export function findCatParts(joints: Iterable<SpringJointLike>): CatParts;

// head-region.ts
export const HEAD_CENTER_UP_M = 0.08, HEAD_RADIUS_M = 0.15;
/** headWorld = the head bone's world position; the circle is centred HEAD_CENTER_UP_M above it. */
export function headCircle(headWorld: Vector3, camera: Camera, width: number, height: number): ScreenCircle;

// vrm-body.ts
/** Radians added to an ear base's rest rotation for a pose. */
export function earOffset(pose: EarPose, side: 'left' | 'right'): { x: number; y: number; z: number };
/** Spring force added to the tail joints' own gravity: world direction and power. */
export function tailForce(mode: TailMode, tSec: number): { x: number; y: number; z: number; power: number };
export const WAG_PERIOD_S: number, LASH_PERIOD_S: number, SWAY_PERIOD_S: number;
export function createVrmBody(vrm: VRM, camera: Camera, viewport: () => { width: number; height: number }): Body;
```

Правила:
- **Поиск частей** (`findCatParts`):
  - уши — суставы, у кости которых имя подходит под `/ear(?!ring)/i` и не подходит под `/hair/i`; хвост — под `/tail/i`;
  - сторона: `left`, если имя подходит под `/(^|[^a-z])l([^a-z]|$)|left/i`, и `right` для `r` / `right`. Ухо без стороны пропускается;
  - цепочка упорядочена от корня к кончику по глубине в дереве;
  - `base` — родитель корневого сустава, если его имя подходит под шаблон уха и он сам не сустав пружины, иначе `null`;
  - на модели пользователя `base` — это `J_Opt_L_CatEar1_01` / `J_Opt_R_CatEar1_01`, а хвост — это 10 суставов `J_Opt_C_CatTail…`.
- **Исходные значения.** `createVrmBody` при создании запоминает исходный поворот каждого `base` и исходные `gravityDir` / `gravityPower` каждого сустава ушей и хвоста.
- **Каждый кадр:**
  - **Уши с `base`.** Поворот = исходный + смещение. Смещение плавно идёт к `earOffset(intent.ears, side)` со скоростью 8/с. `ear-twitch` добавляет короткий всплеск на одно ухо на `ACTION_MS['ear-twitch']`.
  - **Уши без `base`.** Та же поза выражается силой на их суставах: `back` — назад, `droop` — вниз, `up` и `forward` — слегка вверх.
  - **Хвост.** К исходной гравитации суставов добавляется `tailForce(intent.tail, t)`, смена режима плавная (около 0,5 с). `tail-flick` — сильный толчок вбок на `ACTION_MS['tail-flick']`.
- **Где голова.** `headRegion()` берёт мировую позицию нормализованной кости `head` и передаёт её в `headCircle` с размером из `viewport()`. Без кости `head` результат `null`.
- **Углы и силы** — константы в `vrm-body.ts`, их подбирают на живой проверке пользователя. Тесты закрепляют только знаки и симметрию.
- **Модель без ушей и (или) хвоста:** соответствующие части просто пропускаются, без ошибок.

- [ ] **Step 1: Write the failing tests.** Fake joints are three `Object3D` trees with `settings: { gravityDir: new Vector3(0, -1, 0), gravityPower: 0 }`.

```ts
// cat-parts.test.ts
it("finds the user's model layout: ear bases outside the spring, tail root to tip", () => {
  // Hips > J_Opt_C_CatTail1_01 > …Tail2… > …Tail3; Head > J_Opt_L_CatEar1_01 > J_Opt_L_CatEar2_01 > J_Opt_L_CatEar2_end_01,
  // same for R; joints = Ear2/Ear2_end (both sides) + Tail1..3 given in shuffled order
  // -> leftEar.base.name 'J_Opt_L_CatEar1_01', leftEar.joints names [Ear2, Ear2_end], rightEar side 'right',
  //    tail names ['J_Opt_C_CatTail1_01', 'J_Opt_C_CatTail2_01', 'J_Opt_C_CatTail3_01']
});
it('an ear whose spring starts right under the head has no base', () => {
  // Head > Ear_L_1 (joint) > Ear_L_2 (joint) -> leftEar.base null, joints [Ear_L_1, Ear_L_2]
});
it('a model without ears or tail gives nothing', () => {
  // joints: J_Sec_Hair1_01, J_Sec_Hair2_01 -> { leftEar: null, rightEar: null, tail: [] }
});
// head-region.test.ts
it('maps a point in front of the camera to the centre of the window', () => {
  // camera as in stage.ts (fov 30, aspect 400/600, position (0, 0.95, 4.3), lookAt (0, 0.95, 0)), updateMatrixWorld;
  // headCircle(new Vector3(0, 0.95 - HEAD_CENTER_UP_M, 0), camera, 400, 600) -> x ≈ 200, y ≈ 300 (±0.5), 10 < r < 100
});
// vrm-body.test.ts
it('rest adds nothing; back and forward tilt the ear opposite ways; sides mirror', () => {
  // earOffset('rest', 'left') -> {x:0,y:0,z:0}; Math.sign(earOffset('back','left').x) === -Math.sign(earOffset('forward','left').x) != 0;
  // earOffset('side','left').z === -earOffset('side','right').z != 0
});
it('the tail wags side to side; still and limp do not', () => {
  // tailForce('wag', t) x changes sign between t = 0.25 * WAG_PERIOD_S and t = 0.75 * WAG_PERIOD_S;
  // LASH_PERIOD_S < WAG_PERIOD_S < SWAY_PERIOD_S; max |x| of 'sway' over a period < max |x| of 'wag';
  // tailForce('still', t).x === 0 and tailForce('limp', t).x === 0 for t in [0, 0.3, 1.7]; tailForce('limp', 0).y < 0
});
it('a model without ears, tail or head bone plays any intent without errors', () => {   // Review Focus 3
  // fake vrm: { humanoid: { getNormalizedBoneNode: () => null }, springBoneManager: { joints: new Set() } } as unknown as VRM
  // createVrmBody(...).apply(intent with every action kind, 0.016) does not throw; headRegion() === null
});
```

- [ ] **Step 2: Run them to see them fail.** `npx.cmd vitest run src/renderer/src/scene/cat-parts.test.ts src/renderer/src/scene/head-region.test.ts src/renderer/src/scene/vrm-body.test.ts`
- [ ] **Step 3: Implement** `findCatParts`, `headCircle`, `earOffset`, `tailForce`, `createVrmBody` (ears, tail, `headRegion`; corpus actions are Task 6 and arms are Task 7: in this task `apply` ignores `shift`, `glance`, `stretch`, `flinch` and `intent.arms`).
- [ ] **Step 4: Run the tests.** Expected: PASS. Then the end-of-task checks.
- [ ] **Step 5: Commit** `feat: VRM body moves ears and tail`

---

### Task 6: Движения корпуса и веки

**Files:**
- Modify: `src/renderer/src/scene/vrm-body.ts`, `src/renderer/src/scene/life.ts`
- Create: `src/renderer/src/scene/eyelids.ts`
- Test: `src/renderer/src/scene/eyelids.test.ts`, `src/renderer/src/scene/vrm-body.test.ts`

**Interfaces:**
- Consumes: Task 5 `createVrmBody`; `ACTION_MS`.
- Produces:

```ts
// eyelids.ts
export function eyelidWeight(blink: number, doze: number, minClosed: number, forceOpen: boolean): number;
// = Math.max(blink, forceOpen ? 0 : doze, minClosed)
// life.ts
export interface EyeIntent { minClosed: number; forceOpen: boolean }
update(dt: number, cursorNdc: Point | null, eyes?: EyeIntent): void; // in Life
// vrm-body.ts
/** 0..1 strength of an action `elapsedMs` after it started; 0 at the start, at ACTION_MS[kind] and after. */
export function actionEnvelope(kind: BodyAction['kind'], elapsedMs: number): number;
```

Правила:
- **`life.ts`.** Вес `blink` = `eyelidWeight(blink, dozeWeight, eyes.minClosed, eyes.forceOpen)`. При `forceOpen` дремотный наклон головы тоже снимается. Без `eyes` всё как раньше.
- **Действия корпуса** в `apply` прибавляются к позе по правилу «Кто чем владеет в кадре» из Global Constraints. Сила = `actionEnvelope(kind, elapsed)` × амплитуда:
  - `shift` — наклон `hips` вбок ±3°, направление чередуется;
  - `glance` — поворот `head` по горизонтали на 12° в сторону `dir`;
  - `stretch` — `upperArm` с обеих сторон поднимается к ~150° от позы покоя, локти выпрямляются, `spine` выгибается назад на 8°. Руки остаются в кадре 400×600, это проверяет пользователь. Позу рук по настроению потягивание на время приглушает (Task 7);
  - `flinch` — `spine` назад на 6° × `strength`, `head` назад на 8° × `strength`.
- **Одновременность.** Разные действия играют одновременно. Повтор того же вида начинает его заново.
- **Огибающая.**
  - Для `shift`, `glance` и `stretch`: нарастает первые 25 % длительности (плавно), держится, спадает последние 25 %.
  - Для `ear-twitch`, `tail-flick` и `flinch`: пик на 30 % длительности, затем спад.
  - Значение всегда в пределах 0..1.

- [ ] **Step 1: Write the failing tests**

```ts
it('eyelids: the strongest closure wins; forceOpen ignores dozing only', () => {
  expect(eyelidWeight(0, 1, 0, false)).toBe(1);
  expect(eyelidWeight(0, 1, 0, true)).toBe(0);
  expect(eyelidWeight(1, 1, 0, true)).toBe(1);   // a blink still blinks
  expect(eyelidWeight(0.2, 0, 0.5, false)).toBe(0.5);
});
it('action envelopes start and end at zero and peak at one', () => {
  for (const kind of ['ear-twitch', 'tail-flick', 'shift', 'glance', 'stretch', 'flinch'] as const) {
    expect(actionEnvelope(kind, 0)).toBe(0);
    expect(actionEnvelope(kind, ACTION_MS[kind])).toBe(0);
    expect(actionEnvelope(kind, ACTION_MS[kind] + 1000)).toBe(0);
    const peak = Math.max(...Array.from({ length: 101 }, (_, i) => actionEnvelope(kind, (ACTION_MS[kind] * i) / 100)));
    expect(peak).toBeCloseTo(1, 1);
  }
  expect(actionEnvelope('stretch', 1500)).toBe(1);
  expect(actionEnvelope('flinch', 90)).toBeCloseTo(1, 1);
});
```

- [ ] **Step 2: Run them to see them fail.** `npx.cmd vitest run src/renderer/src/scene/eyelids.test.ts src/renderer/src/scene/vrm-body.test.ts`
- [ ] **Step 3: Implement** `eyelidWeight`, the `eyes` parameter in `life.ts`, `actionEnvelope` and the corpus actions in `apply`.
- [ ] **Step 4: Run the tests.** Expected: PASS, the Task 5 test about a model without parts too. Then the end-of-task checks.
- [ ] **Step 5: Commit** `feat: body shifts, glances, stretches and flinches`

---

### Task 7: Руки: позы по настроению, пальцы, дыхание

**Files:**
- Create: `src/renderer/src/scene/arm-poses.ts`
- Modify: `src/renderer/src/scene/vrm-body.ts`, `src/renderer/src/scene/life.ts`
- Test: `src/renderer/src/scene/arm-poses.test.ts`, `src/renderer/src/scene/vrm-body.test.ts`, `src/renderer/src/scene/life.test.ts` (новый)

**Interfaces:**
- Consumes: `ArmPose` (Task 1), `createVrmBody` (Task 5), `actionEnvelope` (Task 6).
- Produces:

```ts
// arm-poses.ts
/** A pose in human terms, degrees. The right arm mirrors the left. */
export interface ArmShape {
  /** Upper arm lifted from the rest drop toward horizontal. */
  lift: number;
  /** Upper arm swung forward, toward the camera. */
  forward: number;
  /** Extra elbow bend, the forearm folding forward. */
  elbow: number;
  /** Hand bent forward at the wrist. */
  wrist: number;
  /** Shoulder raised (+) or dropped (−). */
  shoulder: number;
  /** Curl of each finger joint. */
  fingers: number;
}
export const ARM_SHAPES: Record<ArmPose, ArmShape>;
export interface Euler3 { x: number; y: number; z: number } // radians
export interface ArmOffsets { shoulder: Euler3; upperArm: Euler3; lowerArm: Euler3; hand: Euler3 }
export function armOffsets(shape: ArmShape, side: 'left' | 'right'): ArmOffsets;
export const THUMB_CURL_FACTOR = 0.5;
/** Rotation of one finger joint for a curl; thumb joints curl THUMB_CURL_FACTOR as much. */
export function fingerRotation(curlDeg: number, side: 'left' | 'right', thumb: boolean): Euler3;
/** Each field moved from `current` toward `target` by k (0..1). */
export function blendShape(current: ArmShape, target: ArmShape, k: number): ArmShape;
export const ARM_BLEND_PER_S = 5, ARM_GUARD_BLEND_PER_S = 14;
// life.ts
export const ARM_BREATH_RAD = 0.012;
```

Стартовые формы в градусах. Их подбираем на живой проверке, тест их не закрепляет:

| Поза | lift | forward | elbow | wrist | shoulder | fingers |
|---|---|---|---|---|---|---|
| `rest` | 0 | 0 | 0 | 0 | 0 | 12 |
| `crossed` | 30 | 40 | 100 | 10 | 3 | 20 |
| `clasped` | 10 | 25 | 55 | 30 | 0 | 30 |
| `droop` | −5 | 0 | 0 | 0 | −6 | 8 |
| `guard` | 25 | 35 | 95 | 20 | 5 | 35 |

Правила:
- **`armOffsets` для левой руки** (нормализованный скелет: модель смотрит в +Z, левая рука в T-позе вдоль +X), в радианах:
  - `shoulder.z = shoulder`;
  - `upperArm.z = lift`, `upperArm.y = −forward`;
  - `lowerArm.y = −elbow`;
  - `hand.y = −wrist`;
  - остальные составляющие 0.
- **Правая рука** — зеркало: `x` тот же, у `y` и `z` знак меняется.
- **Пальцы.** `fingerRotation`: для левой `z = −curl`, для правой `z = +curl`, у большого пальца × `THUMB_CURL_FACTOR`. Кости пальцев — 15 на руку из `VRMHumanBoneName`:
  - большой: `Thumb` `Metacarpal` / `Proximal` / `Distal`;
  - остальные: `Index`, `Middle`, `Ring`, `Little` × `Proximal` / `Intermediate` / `Distal`.
- **`vrm-body.ts`, каждый кадр:**
  - текущая форма идёт к `ARM_SHAPES[intent.arms]`: `blendShape(current, target, 1 − exp(−rate·dt))`. Скорость `ARM_GUARD_BLEND_PER_S`, когда цель `guard` (рывок к груди быстрый), иначе `ARM_BLEND_PER_S`;
  - смещения рук пишутся по правилу «Кто чем владеет в кадре»: `upperArm.z` прибавляется к значению из `life.ts`, а `lowerArm.y`, `upperArm.y`, плечи и кисти пишутся как «исходное + смещение»;
  - пока играет потягивание, смещения рук (не пальцев) умножаются на `1 − actionEnvelope('stretch', elapsed)`: руки отдаются потягиванию, а после него возвращаются в позу. Потягивание (Task 6) двигает только `z` рук и `spine.x`;
  - пальцы — «исходное + `fingerRotation`» каждый кадр;
  - отсутствующие кости (в том числе все пальцы) пропускаются без ошибок.
- **`life.ts`.** Руки чуть расходятся на вдохе в такт дыханию корпуса: `leftUpperArm.z = −drop + ARM_BREATH_RAD·s`, `rightUpperArm.z = drop − ARM_BREATH_RAD·s`, где `s` — тот же синус, что у `spine.x`.

- [ ] **Step 1: Write the failing tests**

```ts
// arm-poses.test.ts
it('rest adds nothing to the arms and only relaxes the fingers', () => {
  const o = armOffsets(ARM_SHAPES.rest, 'left');
  for (const e of Object.values(o)) expect(e).toEqual({ x: 0, y: 0, z: 0 });
  expect(ARM_SHAPES.rest.fingers).toBeGreaterThan(0);
});
it('the right arm mirrors the left', () => {
  for (const pose of ['crossed', 'clasped', 'droop', 'guard'] as const) {
    const l = armOffsets(ARM_SHAPES[pose], 'left');
    const r = armOffsets(ARM_SHAPES[pose], 'right');
    for (const b of ['shoulder', 'upperArm', 'lowerArm', 'hand'] as const) {
      expect(r[b].x).toBeCloseTo(l[b].x);
      expect(r[b].y).toBeCloseTo(-l[b].y);
      expect(r[b].z).toBeCloseTo(-l[b].z);
    }
  }
});
it('crossed, clasped and guard bring the arms forward; droop lowers the shoulders', () => {
  for (const pose of ['crossed', 'clasped', 'guard'] as const) {
    expect(armOffsets(ARM_SHAPES[pose], 'left').upperArm.y).toBeLessThan(0);
    expect(armOffsets(ARM_SHAPES[pose], 'left').lowerArm.y).toBeLessThan(0);
  }
  expect(armOffsets(ARM_SHAPES.droop, 'left').shoulder.z).toBeLessThan(0);
});
it('fingers curl toward the palm, mirrored, the thumb less', () => {
  const l = fingerRotation(20, 'left', false);
  expect(l.z).toBeCloseTo(-MathUtils.degToRad(20));
  expect(fingerRotation(20, 'right', false).z).toBeCloseTo(-l.z);
  expect(fingerRotation(20, 'left', true).z).toBeCloseTo(l.z * THUMB_CURL_FACTOR);
});
it('blendShape moves every field by k', () => {
  const half = blendShape(ARM_SHAPES.rest, ARM_SHAPES.crossed, 0.5);
  expect(half.elbow).toBeCloseTo(ARM_SHAPES.crossed.elbow / 2);
  expect(blendShape(ARM_SHAPES.rest, ARM_SHAPES.crossed, 1)).toEqual(ARM_SHAPES.crossed);
});
// vrm-body.test.ts
// fake vrm: humanoid.getNormalizedBoneNode returns Object3Ds for hips, spine, head, left/right Shoulder, UpperArm,
// LowerArm, Hand, IndexProximal, ThumbProximal; springBoneManager.joints empty. Before each apply, simulate life:
// leftUpperArm.z = -1.2, rightUpperArm.z = 1.2, leftLowerArm.z = -0.2, rightLowerArm.z = 0.2, spine.x = 0, head.x = head.y = 0.
it('apply does not accumulate: the same intent gives the same pose frame after frame', () => {
  // arms 'crossed', no actions, dt 0.1: after 100 frames record every bone's rotation; after 100 more each value is the same (±1e-6)
});
it('arms ease into a pose and back to rest', () => {
  // arms 'crossed' for 100 frames -> leftLowerArm.rotation.y ≈ -degToRad(ARM_SHAPES.crossed.elbow) (±1e-3);
  // then 'rest' for 100 frames -> leftLowerArm.rotation.y ≈ 0 and leftIndexProximal.rotation.z ≈ -degToRad(ARM_SHAPES.rest.fingers) (±1e-3)
});
it('a stretch takes the arms over and gives them back', () => {
  // arms 'crossed' settled; one frame with actions [{ kind: 'stretch' }], then frames of 0.1 s:
  // at 1.5 s leftLowerArm.rotation.y ≈ 0 (±1e-6); after 3.5 s it is back near the crossed value (±1e-2)
});
// life.test.ts
it('the arms sway with the breath, mirrored, within ARM_BREATH_RAD', () => {
  // fake vrm: humanoid.getNormalizedBoneNode returns Object3Ds for leftUpperArm and rightUpperArm, null otherwise;
  // lookAt null; expressionManager { setValue() {} }; createLife(vrm, new PerspectiveCamera())
  // 40 updates of 0.1 s (one breath): leftUpperArm.z stays within -degToRad(70) ± ARM_BREATH_RAD (+1e-9),
  // its range is more than ARM_BREATH_RAD, and after each update rightUpperArm.z === -leftUpperArm.z
});
```

Заготовки внутри тестов исполнитель дописывает сам. Значения в комментариях — это утверждения теста.

- [ ] **Step 2: Run them to see them fail.** `npx.cmd vitest run src/renderer/src/scene/arm-poses.test.ts src/renderer/src/scene/vrm-body.test.ts src/renderer/src/scene/life.test.ts`
- [ ] **Step 3: Implement** `arm-poses.ts`, the arms and fingers in `apply`, and the arm breath in `life.ts`.
- [ ] **Step 4: Run the tests.** Expected: PASS, the Task 5 test about a model without parts too. Then the end-of-task checks.
- [ ] **Step 5: Commit** `feat: arms show her mood`

---

### Task 8: Слова на касание в main

**Files:**
- Modify: `src/main/events/types.ts`, `src/main/events/event-notes.ts`, `src/main/director/director.ts`, `config/event-lines.json`
- Create: `src/main/events/touch-words.ts`
- Test: `src/main/events/touch-words.test.ts`, `src/main/events/event-notes.test.ts`, `src/main/events/event-lines.test.ts`

**Interfaces:**
- Consumes: `TouchReport` (Task 4), `Chattiness`.
- Produces:

```ts
// types.ts: PcEvent gets | { kind: 'pet' } | { kind: 'poke'; where: 'head' | 'body'; count: number };
//           EVENT_KINDS gets 'pet', 'poke' (at the end)
// touch-words.ts
export type TouchEvent = Extract<PcEvent, { kind: 'pet' | 'poke' }>;
export const TOUCH_GAP_MS: Record<Chattiness, number>; // quiet 600_000, normal 180_000, chatty 60_000
export interface TouchState { enabled: boolean; chattiness: Chattiness; snoozed: boolean; quiet: boolean; busy: boolean }
export type TouchVerdict = 'speak' | 'disabled' | 'snoozed' | 'quiet' | 'busy' | 'cooldown';
export class TouchWords {
  /** Checks in this order: disabled, snoozed, quiet, busy, cooldown. 'speak' reserves the gap at `now`. */
  consider(now: number, s: TouchState): TouchVerdict;
}
/** Checks data from the renderer: kind pet, or kind poke with where head|body and an integer count >= 1 (above 99 -> 99). */
export function parseTouch(raw: unknown): TouchEvent | null;
```

Правила:
- **Заметки** (`eventNote`):
  - `pet` → `The user is petting your head.`;
  - `poke` → `The user poked you on the ${where}.`, а при `count > 1` дописывается ` That's ${count} times in a minute.`
- **Директор.** В `KIND_COOLDOWN_MS` добавляется `pet: 0, poke: 0` с комментарием «touch kinds never reach the director; TouchWords paces them».
- **`config/event-lines.json`** получает два новых ключа, строки ровно такие:

```json
"pet": [
  "[embarrassed] H-hey! Who said you could pet me?! ...Don't stop.",
  "[embarrassed] Mmh... f-fine, just a little longer, nya.",
  "[embarrassed] I'm not your cat! ...Okay, maybe a little."
],
"poke": [
  "[annoyed] Hey! Stop poking me, baka!",
  "[surprised] Eep! Don't do that!",
  "[annoyed] Poke me one more time and see what happens, dummy."
]
```

- [ ] **Step 1: Write the failing tests**

```ts
// touch-words.test.ts
const free = { enabled: true, chattiness: 'normal', snoozed: false, quiet: false, busy: false } as const;
it('speaks, then waits the chattiness gap', () => {
  for (const [chattiness, gap] of [['chatty', 60_000], ['normal', 180_000], ['quiet', 600_000]] as const) {
    const w = new TouchWords();
    expect(w.consider(0, { ...free, chattiness })).toBe('speak');
    expect(w.consider(gap - 1, { ...free, chattiness })).toBe('cooldown');
    expect(w.consider(gap, { ...free, chattiness })).toBe('speak');
  }
});
it('stays silent when disabled, snoozed, in quiet mode or busy, without using up the gap', () => {   // Review Focus 5 and 4
  const w = new TouchWords();
  expect(w.consider(0, { ...free, enabled: false })).toBe('disabled');
  expect(w.consider(1, { ...free, snoozed: true })).toBe('snoozed');
  expect(w.consider(2, { ...free, quiet: true })).toBe('quiet');
  expect(w.consider(3, { ...free, busy: true })).toBe('busy');
  expect(w.consider(4, free)).toBe('speak');
});
it('a burst of pokes gives one line', () => {
  const w = new TouchWords();
  expect([0, 300, 600, 900].map((t) => w.consider(t, free))).toEqual(['speak', 'cooldown', 'cooldown', 'cooldown']);
});
it('parses touches from the renderer and rejects the rest', () => {
  expect(parseTouch({ kind: 'pet' })).toEqual({ kind: 'pet' });
  expect(parseTouch({ kind: 'poke', where: 'head', count: 2 })).toEqual({ kind: 'poke', where: 'head', count: 2 });
  expect(parseTouch({ kind: 'poke', where: 'body', count: 1000 })).toEqual({ kind: 'poke', where: 'body', count: 99 });
  for (const bad of [null, 'pet', 42, {}, { kind: 'hug' }, { kind: 'poke', where: 'tail', count: 1 },
    { kind: 'poke', where: 'head', count: 0 }, { kind: 'poke', where: 'head', count: 2.5 }, { kind: 'poke', where: 'head' }]) {
    expect(parseTouch(bad)).toBeNull();
  }
});
// event-notes.test.ts
it('describes touches', () => {
  expect(eventNote({ kind: 'pet' })).toBe('The user is petting your head.');
  expect(eventNote({ kind: 'poke', where: 'head', count: 1 })).toBe('The user poked you on the head.');
  expect(eventNote({ kind: 'poke', where: 'body', count: 3 })).toBe("The user poked you on the body. That's 3 times in a minute.");
});
// event-lines.test.ts
it('the shipped event-lines.json has three lines each for pet and poke and no unknown kinds', () => {
  // parseEventLines(readFileSync(join(<repo root>, 'config', 'event-lines.json'), 'utf8'), log):
  // pet and poke have length 3; log was never called
});
```

- [ ] **Step 2: Run them to see them fail.** `npx.cmd vitest run src/main/events/touch-words.test.ts src/main/events/event-notes.test.ts src/main/events/event-lines.test.ts`
- [ ] **Step 3: Implement** the new kinds, the notes, `KIND_COOLDOWN_MS`, the lines, `TouchWords` and `parseTouch`. Every other `Record<EventKind, …>` or exhaustive `switch` that typecheck flags gets the two kinds too.
- [ ] **Step 4: Run the tests.** Expected: PASS. Then the end-of-task checks.
- [ ] **Step 5: Commit** `feat: she sometimes answers a touch`

---

### Task 9: Проводка и заметки

**Files:**
- Modify: `src/shared/ipc.ts`, `src/preload/index.ts`, `src/renderer/src/ui/chat-controller.ts`, `src/renderer/src/main.ts`, `src/main/index.ts`, `docs/plans/2026-12-11-stage-3-4-notes.md`

**Interfaces:**
- Consumes: everything above.
- Produces:
  - `IPC.touch = 'overlay:touch'` (renderer → main, `TouchReport`);
  - `NekoApi.touch(t: TouchReport): void` (`ipcRenderer.send`);
  - в `Chat`:

```ts
/** Face shown instead of the reply's emotion while a touch reaction plays; null hands it back. */
setFaceOverride(e: Emotion | null): void;
/** The reply's emotion (what she shows when nothing overrides it). */
readonly emotion: Emotion;
readonly listening: boolean;
/** Input open, listening or bubble on screen. */
readonly busy: boolean;
```

Правила:
- **`chat-controller.ts`.** Цель смешивания выражений = `faceOverride ?? targetEmotion`. Губы (`aa`), `blink` и логика `targetEmotion` не меняются. `busy` — уже существующая проверка.
- **`renderer/main.ts`:**
  - После загрузки VRM создаются `const body = createVrmBody(vrm, stage.camera, () => ({ width: canvas.clientWidth, height: canvas.clientHeight }))` и `const behavior = new Behavior({ now: () => performance.now(), onTouch: (t) => window.neko.touch(t) })`.
  - **Мышь в `setupPointer`:**
    - `mousemove` → `behavior.pointerMove(sample, body.headRegion())`. Он приходит и во время перетаскивания, поэтому вызов стоит до раннего `return` при активном перетаскивании. `pointermove` в поведение не передаётся, чтобы не было двойных вызовов.
    - `pointerdown`, начавший перетаскивание (левая кнопка по непрозрачному пикселю модели) → `behavior.pointerDown`.
    - `pointerup` / `pointercancel` владельца → `behavior.pointerUp`.
    - `dblclick` → `behavior.doubleClick()`.
    - До создания `behavior` (модель ещё грузится) всё это ничего не делает.
  - **Кадр:**

```ts
const intent = behavior.update(dt * 1000, {
  emotion: chat.emotion, listening: chat.listening, talking: chat.bubbleVisible,
  dozing: dozing && !chat.bubbleVisible, busy: chat.busy,
});
life.setDozing(dozing && !chat.bubbleVisible);
life.update(dt, cursorNdc, { minClosed: intent.eyelids, forceOpen: intent.eyesOpen });
body.apply(intent, dt);
chat.setFaceOverride(intent.face);
chat.update(dt);
vrm.update(dt);
```

- **`main/index.ts`** (рядом со `speaker`):

```ts
const touchWords = new TouchWords();
ipcMain.on(IPC.touch, (e, raw) => {
  if (e.sender !== win.webContents) return;
  const t = parseTouch(raw);
  if (!t) return;
  const verdict = touchWords.consider(Date.now(), {
    enabled: settings.events.enabled, chattiness: eventLoop.chattiness, snoozed: eventLoop.snoozed,
    quiet: quietMode.active, busy: runner.busy,
  });
  log(`[touch] ${t.kind === 'poke' ? `poke ${t.where} ${t.count}` : 'pet'}: ${verdict}`);
  if (verdict === 'speak') void speaker.speak(t);
});
```

Обработчик регистрируется там, где `win`, `eventLoop`, `quietMode`, `runner` и `speaker` уже есть, один раз.

- **Заметки.** В `docs/plans/2026-12-11-stage-3-4-notes.md`, раздел «Заметки для следующих планов», добавить:
  - подход 3 дизайна «Живости» (VRMA для потягивания и больших движений);
  - для плана Live2D: реализовать `Body` (`headRegion`, `apply(BodyIntent)`) на параметрах Live2D, поведение берётся из `src/renderer/src/behavior/` как есть;
  - углы и силы `vrm-body.ts` и формы рук `arm-poses.ts` подобраны на модели пользователя.

- [ ] **Step 1: Implement the wiring** by the rules above.
- [ ] **Step 2: Run the end-of-task checks.** Plus:
  - the behavior-layer grep finds nothing;
  - `out/preload/index.js` and `out/preload/settings.js` each require only `"electron"`;
  - `out/renderer/index.html` exists.
- [ ] **Step 3: Self-review the diff** against every rule of this task. Startup order: no touch is reported before the VRM is loaded.
- [ ] **Step 4: Commit** `feat: wire liveliness into the overlay`

---

## Ручная проверка с пользователем (после финального ревью)

1. **Сама по себе.** Запустить Mochi и понаблюдать минуты две: видно 2–3 мелких движения (ухо, хвост, переступила, глянула в сторону). Ничего не дёргается и не обрезается краем окна.
2. **Настроение.** Сказать ей что-то приятное, потом что-то обидное. Уши и хвост меняются вместе с лицом: при радости хвост машет, при злости уши прижаты, а хвост хлещет.
3. **Руки.**
   - Пальцы чуть согнуты, а не прямые; руки еле заметно дышат.
   - Когда она злится, руки скрещены на груди; смущается — сцеплены перед собой; грустит — плечи опущены.
   - От первого тычка руки дёргаются к груди, от повторных она скрещивает руки.
   - Руки не проходят сквозь грудь и одежду и не уходят за кадр. Если проходят, сказать, в какой позе: углы подберём.
4. **Микрофон.** Нажать `` ` ``: уши торчком. После ответа они возвращаются.
5. **Поглаживание.** Водить мышью по голове, не нажимая: через долю секунды она смущается, глаза прикрыты, уши мягко прижаты, руки сцеплены. Если остановиться, через секунду она прежняя.
6. **Тычок.** Клик по телу: через полсекунды она вздрагивает. Три клика подряд с паузами: сердится сильнее. Иногда что-то говорит, на Normal не чаще раза в 3 минуты.
7. **Другие клики.** Двойной клик открывает поле ввода без вздрагивания. Перетаскивание без вздрагивания. Правый клик открывает меню.
8. **Во время речи.** Ткнуть, пока она отвечает: вздрагивает, речь не обрывается, новой реплики нет.
9. **«Помолчи час».** Тычки и поглаживание только телом, без слов. Потом выключить.
10. **Хвост.** Хвост заметно двигается, не проходит сквозь тело и не улетает за кадр. Если выглядит плохо, сказать, как именно: углы и силы подберём.
11. **Лог.** В `%APPDATA%\neko-companion\logs\mochi.log` есть строки вида `[touch] poke body 1: speak`, но нет текста её реплик.
