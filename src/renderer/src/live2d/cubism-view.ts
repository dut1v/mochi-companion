import type { CubismPhysics, CubismRuntime } from './cubism-runtime';
import type { MixedFrame, ParamRange } from './frame-mixer';
import { figureMatrix, placeFigure } from './placement';
import type { ModelFiles } from './rig';

export interface CubismView {
  /** Every parameter of the model. */
  readonly params: ReadonlyMap<string, ParamRange>;
  draw(frame: MixedFrame, dtSec: number): void;
  /** Opacity 0..255 under a client point, as last drawn. */
  readAlpha(clientX: number, clientY: number): number;
  resize(): void;
}

const SHADER_PREFIX = 'mochi-shaders:/';
const MB = 1024 * 1024;

const ownBuffer = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer;

/** Room for the model that never has to grow while she runs. */
function memoryFor(mocBytes: number): number {
  return Math.ceil((mocBytes * 3 + 64 * MB) / (16 * MB)) * 16 * MB;
}

function openModel(runtime: CubismRuntime, files: ModelFiles) {
  const { CubismFramework, CubismUserModel, LogLevel, Option } = runtime;
  const option = new Option();
  option.logFunction = (message) => console.warn(`[live2d] ${message.trim()}`);
  option.loggingLevel = LogLevel.LogLevel_Warning;
  CubismFramework.startUp(option);
  CubismFramework.initialize(memoryFor(files.moc.byteLength));

  const user = new CubismUserModel();
  user.loadModel(ownBuffer(files.moc), true);
  const model = user.getModel();
  if (!model) throw new Error('the model file does not open');
  user.loadPhysics(ownBuffer(files.physics), files.physics.byteLength);
  // The Framework keeps its physics for subclasses; there is no getter for it.
  const physics = (user as unknown as { _physics: CubismPhysics | null })._physics;
  if (!physics) throw new Error('the physics file does not open');
  return { user, model, physics };
}

async function loadTexture(gl: WebGL2RenderingContext, png: Uint8Array): Promise<WebGLTexture> {
  const url = URL.createObjectURL(new Blob([ownBuffer(png)], { type: 'image/png' }));
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  // A turned or foreshortened arm squeezes its picture one way only: this keeps its thin outline whole.
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
  if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  return texture;
}

/**
 * The Framework fetches its shader files by address, which a page opened from a file cannot do.
 * While `start` runs, requests under our prefix are answered from the texts built into the script.
 */
async function withShaders(shaders: Record<string, string>, start: () => void): Promise<void> {
  const original = window.fetch;
  const asked: Promise<Response>[] = [];
  const missing: string[] = [];
  window.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith(SHADER_PREFIX)) return original(input, init);
    const text = shaders[url.slice(SHADER_PREFIX.length)];
    if (text === undefined) missing.push(url.slice(SHADER_PREFIX.length));
    const answer = Promise.resolve(new Response(text ?? '', { status: text === undefined ? 404 : 200 }));
    asked.push(answer);
    return answer;
  };
  try {
    start();
    await Promise.all(asked);
    // The Framework reads the answers in steps of its own.
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    window.fetch = original;
  }
  if (missing.length > 0) throw new Error(`no shader ${missing[0]}`);
}

/** The model on Live2D's own renderer, drawn into the canvas where the 3D body would stand. */
export async function createCubismView(canvas: HTMLCanvasElement, runtime: CubismRuntime, files: ModelFiles): Promise<CubismView> {
  const { user, model, physics } = openModel(runtime, files);

  const params = new Map<string, ParamRange>();
  const indexOf = new Map<string, number>();
  for (let i = 0; i < model.getParameterCount(); i++) {
    const id = model.getParameterId(i).getString();
    indexOf.set(id, i);
    params.set(id, {
      min: model.getParameterMinimumValue(i),
      max: model.getParameterMaximumValue(i),
      def: model.getParameterDefaultValue(i)
    });
  }

  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
  if (!gl) throw new Error('no WebGL 2 on this PC');
  // The graphics driver restarted: start over with a clean page.
  canvas.addEventListener('webglcontextlost', () => setTimeout(() => location.reload(), 1000));

  const matrix = new runtime.CubismMatrix44();
  const width = () => canvas.clientWidth || window.innerWidth;
  const height = () => canvas.clientHeight || window.innerHeight;
  const resize = () => {
    canvas.width = Math.max(1, Math.round(width() * window.devicePixelRatio));
    canvas.height = Math.max(1, Math.round(height() * window.devicePixelRatio));
    user.setRenderTargetSize(canvas.width, canvas.height);
    matrix.setMatrix(figureMatrix(placeFigure(width(), height()), width(), height(), model.getModel().canvasinfo));
  };
  window.addEventListener('resize', resize);
  resize();

  user.createRenderer(canvas.width, canvas.height);
  const renderer = user.getRenderer();
  renderer.startUp(gl);
  renderer.setIsPremultipliedAlpha(true);
  renderer.setIsCulling(true);
  renderer.useHighPrecisionMask(true);
  renderer.bindTexture(0, await loadTexture(gl, files.texture));
  await withShaders(runtime.shaders, () => renderer.loadShaders(SHADER_PREFIX));

  const pixel = new Uint8Array(4);
  return {
    params,
    resize,
    draw({ values, tail }, dtSec) {
      for (const [id, value] of values) model.setParameterValueByIndex(indexOf.get(id)!, value);
      if (dtSec > 0) physics.evaluate(model, dtSec);
      else physics.interpolate(model, 1);
      for (const [id, value] of tail) {
        const i = indexOf.get(id);
        if (i !== undefined) model.setParameterValueByIndex(i, model.getParameterValueByIndex(i) + value);
      }
      model.update();

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      renderer.setMvpMatrix(matrix);
      renderer.setRenderState(null, [0, 0, canvas.width, canvas.height]);
      renderer.drawModel(SHADER_PREFIX);
    },
    readAlpha(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const x = Math.floor(((clientX - rect.left) / rect.width) * gl.drawingBufferWidth);
      const y = Math.floor((1 - (clientY - rect.top) / rect.height) * gl.drawingBufferHeight);
      if (x < 0 || y < 0 || x >= gl.drawingBufferWidth || y >= gl.drawingBufferHeight) return 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return pixel[3]!;
    }
  };
}
