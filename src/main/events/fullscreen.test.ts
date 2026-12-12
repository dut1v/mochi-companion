import { describe, expect, it } from 'vitest';
import { isDoNotDisturb, isFullscreenState, isFullscreenWindow, needsRetop, type ForegroundInfo } from './fullscreen';

const mon = { x: 0, y: 0, width: 1920, height: 1080 };
const fg = (o: Partial<ForegroundInfo> = {}): ForegroundInfo =>
  ({ app: 'game.exe', title: 'Game', pid: 10, className: 'UnityWndClass', bounds: mon, monitor: mon, ...o });

describe('fullscreen helpers', () => {
  it('a window exactly covering its monitor is fullscreen', () => expect(isFullscreenWindow(fg(), 1)).toBe(true));
  it('a maximized window is not', () => {
    expect(isFullscreenWindow(fg({ bounds: { x: -8, y: -8, width: 1936, height: 1048 } }), 1)).toBe(false);
    expect(isFullscreenWindow(fg({ bounds: { x: -8, y: -8, width: 1936, height: 1096 } }), 1)).toBe(false); // taskbar auto-hide
  });
  it('a smaller window is not', () => expect(isFullscreenWindow(fg({ bounds: { x: 0, y: 0, width: 800, height: 600 } }), 1)).toBe(false));
  it('shell, desktop and our own window are never fullscreen', () => {
    expect(isFullscreenWindow(fg({ app: 'EXPLORER.EXE' }), 1)).toBe(false);
    expect(isFullscreenWindow(fg({ className: 'WorkerW' }), 1)).toBe(false);
    expect(isFullscreenWindow(fg({ className: 'Progman' }), 1)).toBe(false);
    expect(isFullscreenWindow(fg({ pid: 1 }), 1)).toBe(false);
  });
  it('notification states', () => {
    expect([3, 4].map(isFullscreenState)).toEqual([true, true]);
    expect([0, 2, 5].map(isFullscreenState)).toEqual([false, false, false]);
    expect([1, 6].map(isDoNotDisturb)).toEqual([true, true]);
    expect([0, 5].map(isDoNotDisturb)).toEqual([false, false]);
  });
});

describe('needsRetop', () => {
  const w = (o: Partial<{ visible: boolean; topmost: boolean; cloaked: boolean }> = {}) => ({ visible: true, topmost: false, cloaked: false, ...o });
  it('nothing above her: not buried', () => {
    expect(needsRetop([])).toBe(false);
  });
  it('only topmost windows above her: not buried', () => {
    expect(needsRetop([w({ topmost: true }), w({ topmost: true })])).toBe(false);
  });
  it('a visible non-topmost non-cloaked window above her: buried', () => {
    expect(needsRetop([w({ topmost: true }), w()])).toBe(true);
  });
  it('cloaked or invisible windows above her are ignored', () => {
    expect(needsRetop([w({ cloaked: true }), w({ visible: false })])).toBe(false);
  });
});
