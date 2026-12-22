import type { Emotion, Point } from '../../src/shared/types';
import type { Avatar } from '../../src/renderer/src/avatar/avatar';
import { Behavior, type PointerSample } from '../../src/renderer/src/behavior/behavior';
import type { BodyIntent, EarPose, TailMode } from '../../src/renderer/src/behavior/body-intent';
import { LASH_PERIOD_S, SWAY_PERIOD_S, SWISH_PERIOD_S, WAG_PERIOD_S } from '../../src/renderer/src/behavior/body-motion';
import { loadCubism } from '../../src/renderer/src/live2d/cubism-runtime';
import { createCubismView } from '../../src/renderer/src/live2d/cubism-view';
import { createLive2dAvatar } from '../../src/renderer/src/live2d/live2d-avatar';
import { EYE_LEVEL_NDC } from '../../src/renderer/src/live2d/placement';
import { readRig } from '../../src/renderer/src/live2d/rig';
import { Attention } from '../../src/renderer/src/scene/attention';
import { BlinkScheduler } from '../../src/renderer/src/scene/blink';
import { createStage } from '../../src/renderer/src/scene/stage';
import { loadVrmFromBuffer } from '../../src/renderer/src/scene/vrm';
import { createVrmAvatar } from '../../src/renderer/src/scene/vrm-avatar';

declare global {
  interface Window {
    check: {
      start(): Promise<{ mode: 'sheets' | 'speed' | 'reel' | '3d'; part: number; parts: number; files: Record<string, Uint8Array>; vrm: Uint8Array | null }>;
      save(name: string, bytes: Uint8Array): Promise<void>;
      frame(width: number, height: number, rgba: Uint8Array): Promise<void>;
      done(report: { problems: string[]; lines: string[] }): void;
    };
  }
}

const STEP_S = 1 / 30;
/** Where the 3D body's ears and soles are, client px. */
const EARS_AT = 156;
const SOLES_AT = 554;
/** What Live2D's core takes for this model on the user's PC, with some room. */
const MAX_FRAME_MS = 10;
const MAX_REST_FPS = 40;
const EMOTIONS: Emotion[] = ['neutral', 'happy', 'annoyed', 'embarrassed', 'sad', 'surprised', 'sleepy'];
const problems: string[] = [];
const lines: string[] = [];
const problem = (text: string) => void (problems.includes(text) || problems.push(text));

/** What happens to her during a scene; anything left out is quiet. */
interface Acting {
  emotion?: Emotion;
  listening?: boolean;
  talking?: boolean;
  thinking?: boolean;
  dozing?: boolean;
  /** Opening of the mouth; 'speech' = moves as if she spoke. */
  mouth?: number | 'speech';
  cursor?: Point | null;
  /** Shown for one frame at the start. */
  greet?: boolean;
  /** Overrides the behaviour's own intent; actions only on the first frame. */
  intent?: Partial<BodyIntent>;
  petting?: boolean;
  /** Pressed and let go at the start. */
  poke?: boolean;
}

/** One body with the real behaviour code around it, on a clock of its own. */
class Scene {
  timeS = 0;
  private readonly behavior = new Behavior({ now: () => this.timeS * 1000, random: () => 0.999, onTouch: () => {} });

  constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly avatar: Avatar & { readonly fps?: number },
    private readonly afterUpdate: () => void = () => {}
  ) {}

  /** Plays for `seconds`; `onFrame` is told the time since the start. */
  play(seconds: number, a: Acting = {}, onFrame: (t: number) => void = () => {}): void {
    for (const t of this.frames(seconds, a)) onFrame(t);
  }

  /** The same, one drawn frame at a time. */
  *frames(seconds: number, a: Acting): Generator<number, void> {
    const frames = Math.round(seconds / STEP_S);
    const at = (x: number, y: number, buttons: number): PointerSample => ({ clientX: x, clientY: y, screenX: x, screenY: y, buttons });
    const head = this.avatar.headRegion();
    for (let i = 0; i < frames; i++) {
      this.timeS += STEP_S;
      if (a.petting && head) this.behavior.pointerMove(at(head.x + 25 * Math.sin(this.timeS * 12), head.y, 0), head);
      if (a.poke && i === 0) this.behavior.pointerDown(at(this.canvas.clientWidth / 2, 380, 1), head);
      if (a.poke && i === 3) this.behavior.pointerUp(at(this.canvas.clientWidth / 2, 380, 0));
      const intent = {
        ...this.behavior.update(STEP_S * 1000, {
          emotion: a.emotion ?? 'neutral',
          listening: a.listening ?? false,
          talking: a.talking ?? false,
          dozing: a.dozing ?? false,
          busy: false
        }),
        ...a.intent,
        ...(i > 0 && a.intent?.actions ? { actions: [] } : {})
      };
      const speech = 0.4 + 0.4 * Math.sin(this.timeS * 17) * Math.sin(this.timeS * 5.3);
      this.avatar.update(
        {
          intent,
          emotion: intent.face ?? a.emotion ?? 'neutral',
          mouth: a.mouth === 'speech' ? Math.max(0, speech) : (a.mouth ?? 0),
          cursorNdc: a.cursor ?? null,
          dozing: a.dozing ?? false,
          talking: a.talking ?? false,
          thinking: a.thinking ?? false,
          greet: i === 0 && (a.greet ?? false)
        },
        STEP_S
      );
      this.afterUpdate();
      yield (i + 1) * STEP_S;
    }
  }
}

// --- picture sheets ---

type Crop = readonly [x: number, y: number, width: number, height: number];
const WHOLE: Crop = [0, 90, 400, 480];
const HEAD: Crop = [120, 135, 160, 130];
const EYES: Crop = [150, 185, 100, 60];
const UPPER: Crop = [80, 135, 240, 220];
const HAND: Crop = [60, 140, 220, 170];
const TAIL: Crop = [130, 200, 220, 180];

class Sheet {
  private readonly cells: { label: string; picture: HTMLCanvasElement }[] = [];

  constructor(
    private readonly name: string,
    private readonly crop: Crop,
    private readonly zoom: number,
    private readonly columns: number
  ) {}

  add(label: string, from: HTMLCanvasElement): void {
    const [x, y, w, h] = this.crop;
    const k = from.width / from.clientWidth;
    const picture = document.createElement('canvas');
    picture.width = Math.round(w * this.zoom);
    picture.height = Math.round(h * this.zoom);
    const ctx = picture.getContext('2d')!;
    ctx.fillStyle = '#c3c9d4';
    ctx.fillRect(0, 0, picture.width, picture.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(from, x * k, y * k, w * k, h * k, 0, 0, picture.width, picture.height);
    this.cells.push({ label, picture });
  }

  async save(): Promise<void> {
    if (this.cells.length === 0) return;
    const { width, height } = this.cells[0]!.picture;
    const caption = 22;
    const columns = Math.min(this.columns, this.cells.length);
    const sheet = document.createElement('canvas');
    sheet.width = columns * (width + 4);
    sheet.height = Math.ceil(this.cells.length / columns) * (height + caption);
    const ctx = sheet.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.fillStyle = '#222';
    ctx.font = '14px sans-serif';
    this.cells.forEach(({ label, picture }, i) => {
      const x = (i % columns) * (width + 4);
      const y = Math.floor(i / columns) * (height + caption);
      ctx.fillText(label, x + 4, y + 15);
      ctx.drawImage(picture, x, y + caption);
    });
    const blob = await new Promise<Blob | null>((r) => sheet.toBlob(r, 'image/png'));
    await window.check.save(`${this.name}.png`, new Uint8Array(await blob!.arrayBuffer()));
  }
}

// --- measuring ---

function alphaOf(canvas: HTMLCanvasElement, x: number, y: number, width: number, height: number): Uint8Array {
  const gl = canvas.getContext('webgl2')!;
  const px = new Uint8Array(width * height * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(x, canvas.height - y - height, width, height, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return px.filter((_, i) => i % 4 === 3);
}

/** Nothing of her may be cut by the window's left, right or top edge. */
function checkEdges(canvas: HTMLCanvasElement, when: string): void {
  const { width: w, height: h } = canvas;
  const sides: [string, number, number, number, number][] = [
    ['left', 0, 0, 2, h],
    ['right', w - 2, 0, 2, h],
    ['top', 0, 0, w, 2]
  ];
  for (const [side, ...box] of sides) {
    if (alphaOf(canvas, ...box).some((a) => a > 16)) problem(`she touches the ${side} edge of the window: ${when}`);
  }
}

/** First and last row with something solid on it, client px. */
function extent(canvas: HTMLCanvasElement): { top: number; bottom: number } {
  const alpha = alphaOf(canvas, 0, 0, canvas.width, canvas.height); // rows go from the bottom up
  let low = canvas.height;
  let high = -1;
  for (let row = 0; row < canvas.height; row++) {
    let solid = 0;
    for (let x = 0; x < canvas.width; x++) if (alpha[row * canvas.width + x]! > 128) solid++;
    if (solid < 2) continue;
    low = Math.min(low, row);
    high = Math.max(high, row);
  }
  const k = canvas.clientHeight / canvas.height;
  return { top: (canvas.height - 1 - high) * k, bottom: (canvas.height - low) * k };
}

const f1 = (v: number) => v.toFixed(1);

// --- the scenes ---

async function drawSheets(
  canvas: HTMLCanvasElement,
  newScene: () => Scene,
  readAlpha: (x: number, y: number) => number,
  mine: (sheet: number) => boolean
): Promise<void> {
  let sheets = 0;
  const shots = async (
    name: string,
    crop: Crop,
    zoom: number,
    columns: number,
    scenes: { label: string; acting: Acting; at: number[]; before?: (s: Scene) => void }[]
  ) => {
    if (!mine(sheets++)) return;
    const sheet = new Sheet(name, crop, zoom, columns);
    for (const { label, acting, at, before } of scenes) {
      const scene = newScene();
      scene.play(1);
      before?.(scene);
      let next = 0;
      let count = 0;
      scene.play(Math.max(...at) + STEP_S, acting, (t) => {
        if (count++ % 5 === 0) checkEdges(canvas, `${name}, ${label}, ${f1(t)} s`);
        while (next < at.length && t >= at[next]! - 1e-6) {
          sheet.add(at.length > 1 ? `${label} ${f1(at[next]!)} s` : label, canvas);
          next++;
        }
      });
    }
    await sheet.save();
  };

  const rest = newScene();
  rest.play(2);
  const { top, bottom } = extent(canvas);
  lines.push(`ears at ${f1(top)} px, soles at ${f1(bottom)} px`);
  if (Math.abs(top - EARS_AT) > 4) problem(`the ears are at ${f1(top)} px, not at ${EARS_AT}`);
  if (Math.abs(bottom - SOLES_AT) > 4) problem(`the soles are at ${f1(bottom)} px, not at ${SOLES_AT}`);
  const head = rest.avatar.headRegion()!;
  if (readAlpha(head.x, head.y) !== 255) problem('the middle of her head is not solid');
  if (readAlpha(2, 2) !== 0) problem('the corner of the window is not empty');

  await shots('moods', WHOLE, 0.75, 4, EMOTIONS.map((emotion) => ({ label: emotion, acting: { emotion, talking: true }, at: [1.5] })));
  await shots('faces', HEAD, 2.2, 4, EMOTIONS.map((emotion) => ({ label: emotion, acting: { emotion }, at: [3.8] })));
  const ears: EarPose[] = ['rest', 'up', 'forward', 'back', 'side', 'droop', 'soft'];
  await shots('ears', HEAD, 2.2, 4, ears.map((pose) => ({ label: pose, acting: { intent: { ears: pose } }, at: [1.5] })));
  const period: Record<TailMode, number> = {
    sway: SWAY_PERIOD_S, wag: WAG_PERIOD_S, lash: LASH_PERIOD_S, swish: SWISH_PERIOD_S, still: 1, limp: 1
  };
  await shots(
    'tail', TAIL, 0.9, 4,
    (Object.keys(period) as TailMode[]).map((tail) => ({
      label: tail, acting: { intent: { tail } }, at: [0, 1, 2, 3].map((k) => 2 + (k / 4) * period[tail])
    }))
  );
  const looks: [string, Point][] = [
    ['her face', { x: 0, y: EYE_LEVEL_NDC }], ['just above the head', { x: 0, y: 0.6 }], ['up', { x: 0, y: 3 }], ['up right', { x: 3, y: 3 }],
    ['right', { x: 3, y: EYE_LEVEL_NDC }], ['down right', { x: 3, y: -3 }], ['down', { x: 0, y: -3 }], ['down left', { x: -3, y: -3 }],
    ['left', { x: -3, y: EYE_LEVEL_NDC }], ['up left', { x: -3, y: 3 }]
  ];
  await shots('looks', UPPER, 1.6, 5, looks.map(([label, cursor]) => ({ label, acting: { cursor }, at: [1.5] })));
  await shots('eyes', EYES, 3.8, 5, looks.map(([label, cursor]) => ({ label, acting: { cursor }, at: [1.5] })));
  const poked = (s: Scene) => s.play(2.5, { poke: true });
  await shots('states', WHOLE, 0.75, 5, [
    { label: 'listening', acting: { listening: true }, at: [1.5] },
    { label: 'petted', acting: { petting: true }, at: [2.5] },
    { label: 'first poke', acting: { poke: true }, at: [0.6, 1.5] },
    { label: 'second poke', acting: { poke: true }, at: [0.6, 1.5, 2.2], before: poked },
    { label: 'dozing', acting: { dozing: true }, at: [4] },
    { label: 'stretch', acting: { intent: { actions: [{ kind: 'stretch' }], eyelids: 0.8 } }, at: [0.8, 1.5] }
  ]);
  await shots('wave', HAND, 1.5, 4, [{ label: 'wave', acting: { greet: true }, at: [0.2, 0.4, 0.6, 0.9, 1.2, 1.6, 2, 2.3] }]);
  await shots('think', HAND, 1.5, 4, [{ label: 'think', acting: { thinking: true, talking: true }, at: [0.8, 1, 1.2, 1.5, 2, 3, 6, 10.6] }]);
  await shots('sulk', WHOLE, 0.75, 5, [
    { label: 'sulk', acting: { emotion: 'annoyed', talking: true }, at: [0.4, 0.9, 1.7, 2.6, 3.4] },
    { label: 'puff', acting: { emotion: 'annoyed', talking: true }, at: [0.4, 0.9, 1.7, 2.6, 3.4], before: (s) => { s.play(3.8, { emotion: 'annoyed' }); s.play(6); } }
  ]);
  await shots('mouth', HEAD, 2.2, 3, (['neutral', 'happy', 'annoyed'] as const).flatMap((emotion) =>
    [0, 0.4, 0.8].map((mouth) => ({ label: `${emotion} ${mouth}`, acting: { emotion, mouth, talking: true }, at: [3.8] }))
  ));
}

/** How much one frame costs, the graphics card's part included, and how often she needs one. */
function checkSpeed(canvas: HTMLCanvasElement, newScene: () => Scene): void {
  const gl = canvas.getContext('webgl2')!;
  const scene = newScene();
  scene.play(1);
  const times: number[] = [];
  let started = performance.now();
  scene.play(5, { talking: true, mouth: 'speech', emotion: 'happy' }, () => {
    gl.finish();
    times.push(performance.now() - started);
    started = performance.now();
  });
  const average = times.reduce((a, b) => a + b, 0) / times.length;
  lines.push(`a frame: ${average.toFixed(2)} ms on average, ${Math.max(...times).toFixed(1)} ms at worst`);
  if (average > MAX_FRAME_MS) problem(`a frame takes ${average.toFixed(2)} ms, more than ${MAX_FRAME_MS}`);

  const calm = newScene();
  calm.play(1);
  let sum = 0;
  calm.play(10, {}, () => (sum += calm.avatar.fps ?? 60));
  const fps = sum / (10 / STEP_S);
  lines.push(`at rest: ${Math.round(fps)} frames a second, ${f1((fps * average) / 10)} % of one processor core`);
  if (fps > MAX_REST_FPS) problem(`at rest she is drawn ${Math.round(fps)} times a second, more than ${MAX_REST_FPS}`);
}

async function film(canvas: HTMLCanvasElement, scene: Scene): Promise<void> {
  const picture = document.createElement('canvas');
  picture.width = canvas.width;
  picture.height = canvas.height;
  const ctx = picture.getContext('2d', { willReadFrequently: true })!;
  const k = canvas.width / 400;
  const parts: [string, number, Acting][] = [
    ['появилась и машет', 3.5, { greet: true }],
    ['следит за курсором: вправо, вниз, влево, вверх', 1.2, { cursor: { x: 2.5, y: 0.4 } }],
    ['следит за курсором: вправо, вниз, влево, вверх', 1.2, { cursor: { x: 0, y: -2.5 } }],
    ['следит за курсором: вправо, вниз, влево, вверх', 1.2, { cursor: { x: -2.5, y: 0.4 } }],
    ['следит за курсором: вправо, вниз, влево, вверх', 1.4, { cursor: { x: 0, y: 2.5 } }],
    ['слушает', 2, { listening: true }],
    ['думает над ответом', 5, { thinking: true, talking: true }],
    ['отвечает, рада', 4, { emotion: 'happy', talking: true, mouth: 'speech' }],
    ['смутилась', 3, { emotion: 'embarrassed', talking: true, mouth: 'speech' }],
    ['обиделась', 4.5, { emotion: 'annoyed', talking: true }],
    ['грустит', 3, { emotion: 'sad', talking: true, mouth: 'speech' }],
    ['удивилась', 2.5, { emotion: 'surprised', talking: true }],
    ['её гладят', 3, { petting: true }],
    ['ткнули один раз', 2, { poke: true }],
    ['ткнули ещё раз', 3, { poke: true }],
    ['задремала', 4, { dozing: true }],
    ['', 1.5, {}]
  ];
  for (const [caption, seconds, acting] of parts) {
    for (const _ of scene.frames(seconds, acting)) {
      ctx.fillStyle = '#c3c9d4';
      ctx.fillRect(0, 0, picture.width, picture.height);
      ctx.drawImage(canvas, 0, 0);
      ctx.fillStyle = '#222';
      ctx.font = `${15 * k}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(caption, picture.width / 2, 30 * k);
      const { data } = ctx.getImageData(0, 0, picture.width, picture.height);
      await window.check.frame(picture.width, picture.height, new Uint8Array(data.buffer));
    }
  }
}

async function main(): Promise<void> {
  const { mode, part, parts, files, vrm } = await window.check.start();
  const drawn = document.getElementById('drawn') as HTMLCanvasElement;
  const vrmCanvas = document.getElementById('vrm') as HTMLCanvasElement;
  const together = new Sheet('both-bodies', [0, 90, 400, 480], 1.2, 2);

  if (mode !== '3d') {
    const started = performance.now();
    const model = readRig(files);
    const view = await createCubismView(drawn, await loadCubism(), model);
    const quietEyes = () => new Attention(new BlinkScheduler(() => 1));
    const newScene = () => new Scene(drawn, createLive2dAvatar(drawn, view, model, quietEyes()));
    newScene().play(STEP_S);
    const loadMs = performance.now() - started;
    lines.push(`loaded in ${Math.round(loadMs)} ms`);
    // Only alone: windows that load side by side slow each other down.
    if (mode === 'speed' && loadMs > 3000) problem(`loading takes ${Math.round(loadMs)} ms, more than 3000`);
    if (mode === 'reel') {
      await film(drawn, new Scene(drawn, createLive2dAvatar(drawn, view, model)));
      return;
    }
    if (mode === 'speed') {
      checkSpeed(drawn, newScene);
      return;
    }
    await drawSheets(drawn, newScene, view.readAlpha, (sheet) => sheet % parts === part);
    if (part > 0) return;
    newScene().play(2);
    together.add('drawn', drawn);
  }

  if (vrm) {
    const stage = createStage(vrmCanvas);
    const loaded = await loadVrmFromBuffer(vrm);
    stage.scene.add(loaded.scene);
    const avatar = createVrmAvatar(loaded, stage.camera, () => ({ width: vrmCanvas.clientWidth, height: vrmCanvas.clientHeight }));
    new Scene(vrmCanvas, avatar).play(2);
    stage.renderer.render(stage.scene, stage.camera);
    const { top, bottom } = extent(vrmCanvas);
    lines.push(`3D: ears at ${f1(top)} px, soles at ${f1(bottom)} px`);
    if (Math.abs(top - EARS_AT) > 2 || Math.abs(bottom - SOLES_AT) > 2) problem('the 3D body stands elsewhere now: placement.ts must follow');
    together.add('3D', vrmCanvas);
  }
  await together.save();
}

main()
  .catch((err: unknown) => problem(err instanceof Error ? (err.stack ?? err.message) : String(err)))
  .finally(() => window.check.done({ problems, lines }));
