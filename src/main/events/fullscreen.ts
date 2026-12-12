import type { Rect } from '../../shared/types';

export interface ForegroundInfo {
  /** Exe base name; '' when it could not be read (such a window is untrackable but still checked for fullscreen). */
  app: string;
  title: string;
  pid: number;
  className: string;
  bounds: Rect;
  monitor: Rect;
}

export const SHELL_APPS: readonly string[] = [
  'explorer.exe',
  'lockapp.exe',
  'searchhost.exe',
  'shellexperiencehost.exe',
  'startmenuexperiencehost.exe',
  'textinputhost.exe',
];

/** SHQueryUserNotificationState values. */
export const QUNS = {
  notPresent: 1,
  busy: 2,
  d3dFullscreen: 3,
  presentation: 4,
  acceptsNotifications: 5,
  quietTime: 6,
  app: 7,
} as const;

const DESKTOP_CLASSES = ['progman', 'workerw'];

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** True only when the window covers its monitor exactly (a maximized window overhangs by 8 px). */
export function isFullscreenWindow(fg: ForegroundInfo, selfPid: number): boolean {
  if (fg.pid === selfPid) return false;
  if (SHELL_APPS.includes(fg.app.toLowerCase())) return false;
  if (DESKTOP_CLASSES.includes(fg.className.toLowerCase())) return false;
  return sameRect(fg.bounds, fg.monitor);
}

export function isFullscreenState(state: number): boolean {
  return state === QUNS.d3dFullscreen || state === QUNS.presentation;
}

export function isDoNotDisturb(state: number): boolean {
  return state === QUNS.notPresent || state === QUNS.quietTime;
}

export interface WindowAbove {
  visible: boolean;
  topmost: boolean;
  cloaked: boolean;
}

/** True when a visible, non-topmost, non-cloaked window sits above the overlay: Windows demoted her below it. */
export function needsRetop(above: readonly WindowAbove[]): boolean {
  return above.some((w) => w.visible && !w.topmost && !w.cloaked);
}
