import { Vector3 } from 'three';
import type { Camera } from 'three';
import type { ScreenCircle } from '../behavior/body-intent';

export const HEAD_CENTER_UP_M = 0.08, HEAD_RADIUS_M = 0.15;

const centre = new Vector3();
const rim = new Vector3();
const cameraUp = new Vector3();

/**
 * headWorld = the head bone's world position; the circle is centred HEAD_CENTER_UP_M above it.
 * Returns client px of a width x height view. The camera's world matrices must be current.
 */
export function headCircle(headWorld: Vector3, camera: Camera, width: number, height: number): ScreenCircle {
  centre.copy(headWorld);
  centre.y += HEAD_CENTER_UP_M;
  // A point HEAD_RADIUS_M from the centre across the view (along the camera's up) marks the rim.
  cameraUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  rim.copy(centre).addScaledVector(cameraUp, HEAD_RADIUS_M);
  centre.project(camera);
  rim.project(camera);
  const x = ((centre.x + 1) / 2) * width;
  const y = ((1 - centre.y) / 2) * height;
  const rx = ((rim.x + 1) / 2) * width;
  const ry = ((1 - rim.y) / 2) * height;
  return { x, y, r: Math.hypot(rx - x, ry - y) };
}
