import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { HEAD_CENTER_UP_M, headCircle } from './head-region';

/** The camera of stage.ts in a 400x600 window. */
function stageCamera(): PerspectiveCamera {
  const camera = new PerspectiveCamera(30, 400 / 600, 0.1, 20);
  camera.position.set(0, 0.95, 4.3);
  camera.lookAt(0, 0.95, 0);
  camera.updateMatrixWorld();
  return camera;
}

describe('headCircle', () => {
  it('maps a point in front of the camera to the centre of the window', () => {
    const c = headCircle(new Vector3(0, 0.95 - HEAD_CENTER_UP_M, 0), stageCamera(), 400, 600);

    expect(Math.abs(c.x - 200)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(c.y - 300)).toBeLessThanOrEqual(0.5);
    expect(c.r).toBeGreaterThan(10);
    expect(c.r).toBeLessThan(100);
  });

  it('a head higher up and to her left shows up and to the right on screen', () => {
    const c = headCircle(new Vector3(0.2, 1.3, 0), stageCamera(), 400, 600);

    expect(c.x).toBeGreaterThan(200);
    expect(c.y).toBeLessThan(300);
  });
});
