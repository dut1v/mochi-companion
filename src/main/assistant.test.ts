import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../shared/settings';
import type { ChatFn, Settings } from '../shared/types';
import { QUNS } from './events/fullscreen';
import { canDeliverReminder, createAssistant } from './assistant';
import { openMemoryStore, type Reminder } from './memory/memory-store';
import type { ForegroundInfo } from './events/fullscreen';
import type { Win32Probe } from './events/win32';

const NAMES = [
  'open_app', 'open_url', 'web_search', 'set_timer', 'set_reminder', 'list_reminders', 'cancel_reminder',
  'media_control', 'set_volume', 'system_status', 'look_at_screen', 'remember', 'forget'
];

function setup(opts: { tools?: boolean; can?: () => boolean; probe?: Win32Probe | null; other?: () => ForegroundInfo | null; capture?: () => Promise<string | null> } = {}) {
  const settings: Settings = { ...DEFAULT_SETTINGS, tools: { ...DEFAULT_SETTINGS.tools, enabled: opts.tools ?? true } };
  const store = openMemoryStore(':memory:', () => {});
  const delivered: Array<{ r: Reminder; missedAt: string | null }> = [];
  const timers: Array<{ ms: number; cb: () => void; live: boolean }> = [];
  let t = 1_000_000;
  const chat: ChatFn = async function* () {};
  const assistant = createAssistant({
    settings,
    store,
    chat,
    probe: opts.probe ?? null,
    lastOtherForeground: opts.other,
    launcher: { list: async () => [], launch: async () => {} },
    keys: null,
    open: async () => {},
    capture: opts.capture ?? (async () => null),
    load: { sample: () => ({ cpu: 0, freeRam: 1 }) },
    nvidiaSmi: async () => null,
    canSummarize: () => false,
    canDeliver: opts.can ?? (() => true),
    deliver: (r, missedAt) => delivered.push({ r, missedAt }),
    now: () => t,
    setTimer: (ms, cb) => {
      const timer = {
        ms,
        live: true,
        cb: () => {
          timer.live = false; // a fired timer is no longer pending
          cb();
        }
      };
      timers.push(timer);
      return () => {
        timer.live = false;
      };
    },
    log: () => {}
  });
  return { assistant, store, delivered, timers, advance: (ms: number) => (t += ms) };
}

describe('createAssistant', () => {
  it('builds all 13 tools when tools are on', () => {
    const { assistant } = setup();
    expect(assistant.registry?.schemas().map((s) => s.name)).toEqual(NAMES);
  });

  it('tool descriptions: exact wording, Russian trigger words, no «» in any schema', () => {
    const { assistant } = setup();
    const by = Object.fromEntries(assistant.registry!.schemas().map((s) => [s.name, s]));
    const prop = (tool: string, p: string): string => (by[tool].parameters as { properties: Record<string, { description: string }> }).properties[p].description;
    expect(by.open_app.description).toBe(
      'Start a program installed on this PC from the Start menu, e.g. Notepad, Calculator, Steam (Russian: открой, запусти). Never for websites: use open_url.'
    );
    expect(prop('open_app', 'name')).toBe('Program name as the user said it, e.g. "Notepad" or "блокнот"');
    expect(by.open_url.description).toBe(
      'Open a website or online service in the browser, e.g. YouTube is https://www.youtube.com. Only http and https.'
    );
    expect(prop('open_url', 'url')).toBe('Full address, e.g. https://www.youtube.com');
    expect(by.web_search.description).toBe('Search the web for something to read or look up (Russian: найди, поищи). Opens the results in the browser.');
    expect(by.set_timer.description).toBe('Start a countdown for a number of minutes or seconds from now (Russian: таймер). seconds = minutes x 60.');
    expect(prop('set_timer', 'label')).toBe('Short label, e.g. "tea". Leave out the word timer.');
    expect(by.set_reminder.description).toBe('Remind the user at a clock time (Russian: напомни). Example: at "21:00", text "call mom".');
    expect(prop('set_reminder', 'at')).toBe(
      'Clock time "HH:MM" like "21:00" (today, or tomorrow if already past), or "YYYY-MM-DD HH:MM" like "2026-12-24 09:30"'
    );
    expect(prop('set_reminder', 'text')).toBe('What to remind about, short, e.g. "call mom"');
    expect(by.remember.description).toBe(
      'Save a lasting fact about the user when they ask you to remember it (Russian: запомни) or plainly state one (name, birthday, likes). Never for greetings, questions, moods or small talk.'
    );
    expect(by.look_at_screen.description).toBe(
      "Take a screenshot of the user's screen and look at it. Only when the user asks you to look at their screen (Russian: посмотри на экран)."
    );
    expect(by.media_control.description).toMatch(/ \(Russian: пауза, следующий трек\)$/);
    expect(by.set_volume.description).toMatch(/ \(Russian: громкость, тише, громче\)$/);
    expect(by.system_status.description).toMatch(/ \(Russian: как там комп\)$/);
    expect(JSON.stringify(by)).not.toMatch(/[«»]/);
  });

  it('no tools when tools are off', () => {
    const { assistant } = setup({ tools: false });
    expect(assistant.registry).toBeNull();
  });

  it('a timer set through the registry arms the scheduler and is delivered when due', async () => {
    const { assistant, timers, delivered, advance } = setup();
    assistant.scheduler.start(1_000_000);
    const res = await assistant.registry!.call({ name: 'set_timer', args: { seconds: 30, label: 'tea' } }, { signal: new AbortController().signal, now: () => 1_000_000 });
    expect(res.ok).toBe(true);
    const armed = timers.filter((x) => x.live);
    expect(armed).toHaveLength(1);
    advance(30_000);
    armed[0].cb();
    expect(delivered).toHaveLength(1);
    expect(delivered[0].r.text).toBe('tea');
  });

  it('reminders wait for the user to come back', () => {
    let can = false;
    const { assistant, store, delivered, timers, advance } = setup({ can: () => can });
    store.addReminder('reminder', 'call mom', 1_000_500, 1_000_000);
    assistant.scheduler.start(1_000_000);
    advance(1000); // now it is due
    timers.filter((x) => x.live).at(-1)!.cb(); // the timer fires while delivery is blocked
    expect(delivered).toHaveLength(0);
    const retry = timers.filter((x) => x.live);
    expect(retry).toHaveLength(1);
    expect(retry[0].ms).toBe(1000);
    can = true;
    retry[0].cb();
    expect(delivered).toHaveLength(1);
  });

  describe('look_at_screen privacy guard', () => {
    const R = { bounds: { x: 0, y: 0, width: 10, height: 10 }, monitor: { x: 0, y: 0, width: 10, height: 10 }, className: 'X' };
    const own: ForegroundInfo = { app: 'electron.exe', title: 'Mochi', pid: process.pid, ...R };
    const keepass: ForegroundInfo = { app: 'KeePassXC.exe', title: 'Vault', pid: 4242, ...R };
    const probeOf = (f: ForegroundInfo): Win32Probe => ({
      foreground: () => f, windowApps: () => [], notificationState: () => 0, isBuried: () => false, raiseTopmost: () => {}, programOf: () => null
    });
    const call = (a: ReturnType<typeof setup>) =>
      a.assistant.registry!.call({ name: 'look_at_screen', args: { question: 'q' } }, { signal: new AbortController().signal, now: () => 0 });

    it('her own window in front: the private window behind her still blocks the shot', async () => {
      const capture = vi.fn(async () => 'AAAA');
      const s = setup({ probe: probeOf(own), other: () => keepass, capture });
      const r = await call(s);
      expect(r.ok).toBe(false);
      expect(capture).not.toHaveBeenCalled();
    });

    it('her own window in front and nothing known behind: the shot is allowed', async () => {
      const capture = vi.fn(async () => 'AAAA');
      const r = await call(setup({ probe: probeOf(own), other: () => null, capture }));
      expect(r.ok).toBe(true);
      expect(capture).toHaveBeenCalledOnce();
    });
  });

  it('close stops the scheduler', () => {
    const { assistant, store, timers } = setup();
    store.addReminder('timer', 'x', 1_100_000, 1_000_000);
    assistant.scheduler.start(1_000_000);
    expect(timers.some((x) => x.live)).toBe(true);
    assistant.close();
    expect(timers.every((x) => !x.live)).toBe(true);
  });

  describe('canDeliverReminder', () => {
    const clear = { busy: false, away: false, notificationState: 0, quietAuto: false };
    it('delivers when nothing is in the way', () => expect(canDeliverReminder(clear)).toBe(true));
    it('holds during a user turn', () => expect(canDeliverReminder({ ...clear, busy: true })).toBe(false));
    it('holds while the user is away', () => expect(canDeliverReminder({ ...clear, away: true })).toBe(false));
    it('holds on a locked screen (QUNS 1)', () => expect(canDeliverReminder({ ...clear, notificationState: QUNS.notPresent })).toBe(false));
    it('away does not hold while quiet mode is on for a fullscreen app (she shows up for the notice)', () =>
      expect(canDeliverReminder({ ...clear, away: true, quietAuto: true })).toBe(true));
    it.each([
      ['busy (QUNS 2)', QUNS.busy],
      ['D3D fullscreen (QUNS 3)', QUNS.d3dFullscreen],
      ['presentation (QUNS 4)', QUNS.presentation]
    ])('away does not hold in %s: passive in front of a film or a game', (_n, state) =>
      expect(canDeliverReminder({ ...clear, away: true, notificationState: state })).toBe(true));
    it('away still holds in plain idle (QUNS 5)', () => expect(canDeliverReminder({ ...clear, away: true, notificationState: QUNS.acceptsNotifications })).toBe(false));
    it('a locked screen still holds even in auto quiet mode', () =>
      expect(canDeliverReminder({ ...clear, away: true, quietAuto: true, notificationState: QUNS.notPresent })).toBe(false));
    it('a running turn still holds in quiet mode', () => expect(canDeliverReminder({ ...clear, busy: true, quietAuto: true })).toBe(false));
    it('does not hold for Windows quiet time (QUNS 6)', () => expect(canDeliverReminder({ ...clear, notificationState: QUNS.quietTime })).toBe(true));
  });
});
