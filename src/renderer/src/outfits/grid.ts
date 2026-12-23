/** Which card an arrow key goes to (the index), or null for any other key. `boxes`: the top left corners, in order. */
export function step(boxes: readonly { x: number; y: number }[], at: number, key: string): number | null {
  if (key === 'ArrowRight') return (at + 1) % boxes.length;
  if (key === 'ArrowLeft') return (at - 1 + boxes.length) % boxes.length;
  const way = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
  if (way === 0) return null;
  const from = boxes[at]!;
  let best = at;
  let row = Infinity;
  let aside = Infinity;
  boxes.forEach((b, i) => {
    const dy = (b.y - from.y) * way;
    const dx = Math.abs(b.x - from.x);
    if (dy < 1 || dy > row + 1 || (dy > row - 1 && dx >= aside)) return;
    best = i;
    row = dy;
    aside = dx;
  });
  return best;
}
