// Live check of the Win32 probe. Never prints window titles, only their length.
import { isFullscreenWindow } from '../src/main/events/fullscreen';
import { createWin32Probe } from '../src/main/events/win32';

// Created twice on purpose: a second probe in the same process must also work.
for (const round of [1, 2]) {
  const probe = createWin32Probe((line) => console.log(line));
  if (!probe) {
    console.log(`probe ${round} unavailable`);
    process.exit(1);
  }
  const fg = probe.foreground();
  if (fg) {
    console.log(`foreground: ${fg.app} title=${fg.title.length} chars fullscreen=${isFullscreenWindow(fg, process.pid)}`);
  } else {
    console.log('foreground: none');
  }
  const apps = probe.windowApps();
  console.log(`apps: ${apps.length} ${apps.slice(0, 10).join(', ')}`);
  console.log(`notification state: ${probe.notificationState()}`);
}
