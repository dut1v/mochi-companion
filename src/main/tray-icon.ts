// The tray icon is drawn in code (no binary assets): a pink head with two triangular ears.

type P = readonly [number, number];

function inTriangle(p: P, a: P, b: P, c: P): boolean {
  const side = (u: P, v: P, w: P): number => (u[0] - w[0]) * (v[1] - w[1]) - (v[0] - w[0]) * (u[1] - w[1]);
  const d1 = side(p, a, b);
  const d2 = side(p, b, c);
  const d3 = side(p, c, a);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

/** BGRA bitmap (size x size): pink circle with two triangular ears, transparent background. */
export function trayIconBitmap(size: number): Buffer {
  const buf = Buffer.alloc(size * size * 4);
  const leftEar: [P, P, P] = [[0.15, 0.08], [0.12, 0.5], [0.44, 0.34]];
  const rightEar: [P, P, P] = leftEar.map(([x, y]) => [1 - x, y] as P) as [P, P, P];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p: P = [(x + 0.5) / size, (y + 0.5) / size];
      const head = Math.hypot(p[0] - 0.5, p[1] - 0.62) <= 0.31;
      const ear = inTriangle(p, ...leftEar) || inTriangle(p, ...rightEar);
      if (!head && !ear) continue;
      const i = (y * size + x) * 4;
      buf[i] = 0xb4; // B
      buf[i + 1] = 0x69; // G
      buf[i + 2] = 0xff; // R  (hot pink)
      buf[i + 3] = 255;
    }
  }
  return buf;
}
