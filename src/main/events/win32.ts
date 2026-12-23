import type { Rect } from '../../shared/types';
import { needsRetop, type ForegroundInfo, type WindowAbove } from './fullscreen';

export interface Win32Probe {
  foreground(): ForegroundInfo | null;
  /** Exe names of visible top-level windows. A window whose full title satisfies `skipTitle` is left out; titles never leave the probe. */
  windowApps(skipTitle?: (title: string) => boolean): string[];
  notificationState(): number;
  /** True when a visible, non-topmost, non-cloaked window is above `hwnd` in z-order (her topmost position was lost). */
  isBuried(hwnd: bigint): boolean;
  /** Re-assert HWND_TOPMOST without moving, sizing or activating. */
  raiseTopmost(hwnd: bigint): void;
  /** Full path and product name of a running program, to name a game. null: it cannot be read. */
  programOf(pid: number): { path: string; product: string | null } | null;
}

const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const MONITOR_DEFAULTTONEAREST = 2;
const GW_OWNER = 4;
const GWL_EXSTYLE = -20;
const WS_EX_TOOLWINDOW = 0x80;
const DWMWA_CLOAKED = 14;
const GW_HWNDPREV = 3;
const WS_EX_TOPMOST = 0x8;
const HWND_TOPMOST = -1;
const SWP_NOSIZE = 0x1;
const SWP_NOMOVE = 0x2;
const SWP_NOACTIVATE = 0x10;
/** Upper bound for the walk up the z-order. */
const MAX_ABOVE = 2000;

/** Decode a UTF-16 buffer, cut at the first NUL. */
function utf16(buf: Buffer): string {
  for (let i = 0; i + 1 < buf.length; i += 2) {
    if (buf[i] === 0 && buf[i + 1] === 0) return buf.toString('utf16le', 0, i);
  }
  return buf.toString('utf16le');
}

function baseName(path: string): string {
  return path.slice(Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) + 1);
}

/** The ProductName from the version block of a program file, in the file's own language; null when it has none. */
export function productName(koffi: typeof import('koffi'), path: string): string | null {
  const version = koffi.load('version.dll');
  const GetFileVersionInfoSizeW = version.func('__stdcall', 'GetFileVersionInfoSizeW', 'uint32_t', ['str16', 'void *']);
  const GetFileVersionInfoW = version.func('__stdcall', 'GetFileVersionInfoW', 'int', ['str16', 'uint32_t', 'uint32_t', 'void *']);
  const size = GetFileVersionInfoSizeW(path, null);
  if (!size) return null;
  const info = Buffer.alloc(size);
  if (!GetFileVersionInfoW(path, 0, size, info)) return null;
  return readProductName(info);
}

/** Finds the 'ProductName' string in a VS_VERSIONINFO block: String { wLength, wValueLength, wType, szKey, padding, Value }. */
export function readProductName(info: Buffer): string | null {
  const key = Buffer.from('ProductName\0', 'utf16le');
  const at = info.indexOf(key);
  if (at < 6) return null;
  const chars = info.readUInt16LE(at - 4); // wValueLength counts UTF-16 characters, the final NUL included
  const start = (at + key.length + 3) & ~3; // values start on a 32-bit boundary
  if (chars === 0 || start + chars * 2 > info.length) return null;
  return utf16(info.subarray(start, start + chars * 2)).trim() || null;
}

/** Never logs window titles. Returns null when koffi or the DLLs cannot be loaded. */
export function createWin32Probe(log: (line: string) => void, selfPid: number = process.pid): Win32Probe | null {
  try {
    // Lazy require: a koffi that fails to load must not break app startup.
    const koffi: typeof import('koffi') = require('koffi');
    const user32 = koffi.load('user32.dll');
    const kernel32 = koffi.load('kernel32.dll');
    const shell32 = koffi.load('shell32.dll');
    const dwmapi = koffi.load('dwmapi.dll');

    const GetForegroundWindow = user32.func('__stdcall', 'GetForegroundWindow', 'void *', []);
    const GetWindowThreadProcessId = user32.func('__stdcall', 'GetWindowThreadProcessId', 'uint32_t', ['void *', 'void *']);
    const GetWindowTextW = user32.func('__stdcall', 'GetWindowTextW', 'int', ['void *', 'void *', 'int']);
    const GetClassNameW = user32.func('__stdcall', 'GetClassNameW', 'int', ['void *', 'void *', 'int']);
    const GetWindowRect = user32.func('__stdcall', 'GetWindowRect', 'int', ['void *', 'void *']);
    const MonitorFromWindow = user32.func('__stdcall', 'MonitorFromWindow', 'void *', ['void *', 'uint32_t']);
    const GetMonitorInfoW = user32.func('__stdcall', 'GetMonitorInfoW', 'int', ['void *', 'void *']);
    const IsWindowVisible = user32.func('__stdcall', 'IsWindowVisible', 'int', ['void *']);
    const GetWindow = user32.func('__stdcall', 'GetWindow', 'void *', ['void *', 'uint32_t']);
    const GetWindowLongPtrW = user32.func('__stdcall', 'GetWindowLongPtrW', 'intptr_t', ['void *', 'int']);
    // intptr_t HWND variants: a BigInt from win.getNativeWindowHandle() can be passed directly.
    const GetWindowI = user32.func('__stdcall', 'GetWindow', 'intptr_t', ['intptr_t', 'uint32_t']);
    const IsWindowVisibleI = user32.func('__stdcall', 'IsWindowVisible', 'int', ['intptr_t']);
    const GetWindowLongPtrWI = user32.func('__stdcall', 'GetWindowLongPtrW', 'intptr_t', ['intptr_t', 'int']);
    const DwmGetWindowAttributeI = dwmapi.func('__stdcall', 'DwmGetWindowAttribute', 'int32_t', ['intptr_t', 'uint32_t', 'void *', 'uint32_t']);
    const SetWindowPos = user32.func('__stdcall', 'SetWindowPos', 'int', ['intptr_t', 'intptr_t', 'int', 'int', 'int', 'int', 'uint32_t']);
    const EnumWindowsProto = koffi.proto('__stdcall', null, 'int', ['void *', 'intptr_t']);
    const EnumWindows = user32.func('__stdcall', 'EnumWindows', 'int', [koffi.pointer(EnumWindowsProto), 'intptr_t']);
    const OpenProcess = kernel32.func('__stdcall', 'OpenProcess', 'void *', ['uint32_t', 'int', 'uint32_t']);
    const CloseHandle = kernel32.func('__stdcall', 'CloseHandle', 'int', ['void *']);
    const QueryFullProcessImageNameW = kernel32.func('__stdcall', 'QueryFullProcessImageNameW', 'int', ['void *', 'uint32_t', 'void *', 'void *']);
    const DwmGetWindowAttribute = dwmapi.func('__stdcall', 'DwmGetWindowAttribute', 'int32_t', ['void *', 'uint32_t', 'void *', 'uint32_t']);
    const SHQueryUserNotificationState = shell32.func('__stdcall', 'SHQueryUserNotificationState', 'int32_t', ['void *']);

    const reported = new Set<string>();
    const reportOnce = (name: string, err: unknown): void => {
      if (reported.has(name)) return;
      reported.add(name);
      log(`[events] win32 ${name} failed: ${(err as Error).message}`);
    };
    const guard = <T>(name: string, fallback: T, fn: () => T): T => {
      try {
        return fn();
      } catch (err) {
        reportOnce(name, err);
        return fallback;
      }
    };

    const pidOf = (hwnd: unknown): number => {
      const pid = new Uint32Array(1);
      GetWindowThreadProcessId(hwnd, pid);
      return pid[0];
    };

    const pathOf = (pid: number): string | null => {
      const h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
      if (!h) return null;
      try {
        const buf = Buffer.alloc(520 * 2);
        const size = new Uint32Array([520]);
        if (!QueryFullProcessImageNameW(h, 0, buf, size)) return null;
        return buf.toString('utf16le', 0, size[0] * 2) || null;
      } finally {
        CloseHandle(h);
      }
    };
    const exeOf = (pid: number): string | null => baseName(pathOf(pid) ?? '') || null;

    const rectOf = (r: Int32Array): Rect => ({ x: r[0], y: r[1], width: r[2] - r[0], height: r[3] - r[1] });

    return {
      foreground: () => guard<ForegroundInfo | null>('foreground', null, () => {
        const hwnd = GetForegroundWindow();
        if (!hwnd) return null;
        const pid = pidOf(hwnd);
        // An unreadable exe name gives '': the fullscreen rectangle check does not need the name.
        const app = exeOf(pid) ?? '';
        const titleBuf = Buffer.alloc(512 * 2 + 2);
        const titleLen = GetWindowTextW(hwnd, titleBuf, 512);
        const title = titleLen > 0 ? utf16(titleBuf) : '';
        const classBuf = Buffer.alloc(256 * 2 + 2);
        GetClassNameW(hwnd, classBuf, 256);
        const className = utf16(classBuf);
        const win = new Int32Array(4);
        if (!GetWindowRect(hwnd, win)) return null;
        const bounds = rectOf(win);
        let monitor = bounds;
        const hmon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        if (hmon) {
          const info = Buffer.alloc(40);
          info.writeUInt32LE(40, 0);
          if (GetMonitorInfoW(hmon, info)) {
            const m = new Int32Array(4);
            for (let i = 0; i < 4; i++) m[i] = info.readInt32LE(4 + i * 4);
            monitor = rectOf(m);
          }
        }
        return { app, title, pid, className, bounds, monitor };
      }),

      windowApps: (skipTitle) => guard<string[]>('windowApps', [], () => {
        const seen = new Map<string, string>();
        const cb = koffi.register((hwnd: unknown): number => {
          try {
            if (!IsWindowVisible(hwnd)) return 1;
            if (GetWindow(hwnd, GW_OWNER)) return 1;
            if ((Number(GetWindowLongPtrW(hwnd, GWL_EXSTYLE)) & WS_EX_TOOLWINDOW) !== 0) return 1;
            const titleBuf = Buffer.alloc(8);
            if (GetWindowTextW(hwnd, titleBuf, 3) <= 0) return 1;
            const cloaked = new Uint32Array(1);
            if (DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, cloaked, 4) === 0 && cloaked[0] !== 0) return 1;
            const pid = pidOf(hwnd);
            if (pid === selfPid) return 1;
            if (skipTitle) {
              const full = Buffer.alloc(512 * 2 + 2);
              const len = GetWindowTextW(hwnd, full, 512);
              if (len > 0 && skipTitle(utf16(full))) return 1;
            }
            const app = exeOf(pid);
            if (app && !seen.has(app.toLowerCase())) seen.set(app.toLowerCase(), app);
          } catch (err) {
            // one bad window must not abort the enumeration; log the first error only
            reportOnce('windowApps', err);
          }
          return 1;
        }, koffi.pointer(EnumWindowsProto));
        try {
          EnumWindows(cb, 0);
        } finally {
          koffi.unregister(cb);
        }
        return [...seen.values()];
      }),

      notificationState: () => guard<number>('notificationState', 0, () => {
        const out = new Int32Array(1);
        const hr = SHQueryUserNotificationState(out);
        return hr === 0 ? out[0] : 0;
      }),

      isBuried: (hwnd) => guard<boolean>('isBuried', false, () => {
        const above: WindowAbove[] = [];
        let h = BigInt(GetWindowI(hwnd, GW_HWNDPREV));
        for (let i = 0; h !== 0n && i < MAX_ABOVE; i++) {
          const cloaked = new Uint32Array(1);
          const cloakedOk = DwmGetWindowAttributeI(h, DWMWA_CLOAKED, cloaked, 4) === 0 && cloaked[0] !== 0;
          above.push({
            visible: IsWindowVisibleI(h) !== 0,
            topmost: (Number(GetWindowLongPtrWI(h, GWL_EXSTYLE)) & WS_EX_TOPMOST) !== 0,
            cloaked: cloakedOk
          });
          h = BigInt(GetWindowI(h, GW_HWNDPREV));
        }
        return needsRetop(above);
      }),

      raiseTopmost: (hwnd) => guard<void>('raiseTopmost', undefined, () => {
        SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
      }),

      programOf: (pid) => guard<{ path: string; product: string | null } | null>('programOf', null, () => {
        const path = pathOf(pid);
        return path === null ? null : { path, product: guard('productName', null, () => productName(koffi, path)) };
      }),
    };
  } catch (err) {
    log(`[events] win32 probe unavailable: ${(err as Error).message}`);
    return null;
  }
}
