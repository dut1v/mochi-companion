import { describe, expect, it } from 'vitest';
import { DragSession } from './drag-state';

describe('DragSession', () => {
  it('ignores a second begin while dragging', () => {
    const s = new DragSession();
    expect(s.begin(1)).toBe(true);
    expect(s.begin(2)).toBe(false);
    expect(s.isOwner(1)).toBe(true);
  });
  it('ignores end from a foreign pointer', () => {
    const s = new DragSession();
    s.begin(1);
    expect(s.end(2)).toBe(false);
    expect(s.active).toBe(true);
    expect(s.end(1)).toBe(true);
  });
  it('recovers from a lost end (no pointerId) and is idempotent', () => {
    const s = new DragSession();
    s.begin(1);
    expect(s.end()).toBe(true);
    expect(s.active).toBe(false);
    expect(s.end()).toBe(false);
    expect(s.begin(3)).toBe(true);
  });
});
