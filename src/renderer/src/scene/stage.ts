import { AmbientLight, DirectionalLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';

export interface Stage {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  onFrame(cb: (dt: number) => void): void;
  readAlpha(clientX: number, clientY: number): number;
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 20);
  // Frames a ~1.6 m model fully with ~130 px of headroom above the head for the speech bubble
  // (up to 5 lines); the head stays in the upper third and the feet in frame.
  camera.position.set(0, 0.95, 4.3);
  camera.lookAt(0, 0.95, 0);

  const sun = new DirectionalLight(0xffffff, Math.PI * 0.9);
  sun.position.set(1, 1.5, 2);
  scene.add(sun, new AmbientLight(0xffffff, 0.8));

  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  const frameCallbacks: Array<(dt: number) => void> = [];
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    for (const cb of frameCallbacks) cb(dt);
    renderer.render(scene, camera);
  });

  const pixel = new Uint8Array(4);
  const readAlpha = (clientX: number, clientY: number): number => {
    const gl = renderer.getContext();
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((clientX - rect.left) / rect.width) * gl.drawingBufferWidth);
    const y = Math.floor((1 - (clientY - rect.top) / rect.height) * gl.drawingBufferHeight);
    if (x < 0 || y < 0 || x >= gl.drawingBufferWidth || y >= gl.drawingBufferHeight) return 0;
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return pixel[3];
  };

  return { renderer, scene, camera, onFrame: (cb) => void frameCallbacks.push(cb), readAlpha };
}
