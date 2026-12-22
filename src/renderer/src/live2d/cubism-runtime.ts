import type { CanvasInfo } from './placement';

// Only what Mochi uses of Live2D's code. The code itself is not in this repository: scripts/setup-cubism.ts
// puts it next to the page, where these two globals come from.

export interface CubismModel {
  getParameterCount(): number;
  getParameterId(index: number): { getString(): string };
  getParameterMinimumValue(index: number): number;
  getParameterMaximumValue(index: number): number;
  getParameterDefaultValue(index: number): number;
  getParameterValueByIndex(index: number): number;
  /** Keeps the value inside the parameter's range. */
  setParameterValueByIndex(index: number, value: number): void;
  update(): void;
  /** Cubism Core's own model. */
  getModel(): { canvasinfo: CanvasInfo };
}

export interface CubismPhysics {
  evaluate(model: CubismModel, dtSec: number): void;
  /** Writes the outputs of the last evaluated state again; weight 1 = exactly it. */
  interpolate(model: CubismModel, weight: number): void;
}

export interface CubismRenderer {
  startUp(gl: WebGL2RenderingContext): void;
  setIsPremultipliedAlpha(on: boolean): void;
  setIsCulling(on: boolean): void;
  useHighPrecisionMask(on: boolean): void;
  bindTexture(index: number, texture: WebGLTexture): void;
  /** Fetches the shader files from under this address. */
  loadShaders(prefix: string): void;
  setMvpMatrix(matrix: CubismMatrix44): void;
  setRenderState(framebuffer: WebGLFramebuffer | null, viewport: number[]): void;
  drawModel(shaderPrefix: string): void;
}

export interface CubismMatrix44 {
  setMatrix(values: Float32Array): void;
}

export interface CubismUserModel {
  loadModel(moc: ArrayBuffer, checkConsistency: boolean): void;
  getModel(): CubismModel | null;
  loadPhysics(json: ArrayBuffer, size: number): void;
  createRenderer(width: number, height: number): void;
  getRenderer(): CubismRenderer;
  setRenderTargetSize(width: number, height: number): void;
}

/** What scripts/cubism-entry.ts exports, plus the shader texts by file name. */
export interface CubismRuntime {
  CubismFramework: {
    startUp(option: object): boolean;
    /** Bytes of memory for Cubism Core. */
    initialize(memorySize: number): void;
  };
  Option: new () => { logFunction: (message: string) => void; loggingLevel: number };
  LogLevel: { LogLevel_Warning: number };
  CubismUserModel: new () => CubismUserModel;
  CubismMatrix44: new () => CubismMatrix44;
  shaders: Record<string, string>;
}

declare global {
  interface Window {
    Live2DCubismCore?: object;
    MochiCubism?: CubismRuntime;
  }
}

function addScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`${src} does not load`));
    document.head.append(script);
  });
}

/** Loads Live2D's code; the Framework looks for the Core as soon as it runs. */
export async function loadCubism(): Promise<CubismRuntime> {
  await addScript('cubism/live2dcubismcore.min.js');
  await addScript('cubism/framework.js');
  if (!window.Live2DCubismCore || !window.MochiCubism) throw new Error("Live2D's code did not start");
  return window.MochiCubism;
}
