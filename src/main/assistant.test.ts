import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../shared/settings';
import type { ChatFn, Notice, Settings } from '../shared/types';
import { QUNS } from './events/fullscreen';
import { canDeliverReminder, createAssistant } from './assistant';
import { openMemoryStore, type Reminder } from './memory/memory-store';

const NAMES = [
  'open_app', 'open_url', 'web_search', 'set_timer', 'set_reminder', 'list_reminders', 'cancel_reminder',
  'media_control', 'set_volume', 'system_status', 'look_at_screen', 'remember', 'forget'
];

function setup(opts: { tools?: boolean; can?: () => boolean } = {}) {
  const settings: Settings = { ...DEFAULT_SETTINGS, tools: { ...DEFAULT_SETTINGS.tools, enabled: opts.tools ?? true } };
  const store = openMemoryStore(':memory:', () => {});
  const delivered: Array<{ n: Notice; r: Reminder }> = [];
  const timers: Array<{ ms: number; cb: () => void; live: boolean }> = [];
  let t = 1_000_000;
  const chat: ChatFn = async function* () {};
  const assistant = createAssistant({
    settings,
    store,
    chat,
    probe: null,
    launcher: { list: async () => [], launch: async () => {} },
    keys: null,
    open: async () => {},
    capture: async () => null,
    load: { sample: () => ({ cpu: 0, freeRam: 1 }) },
    nvidiaSmi: async () => null,
    canSummarize: () => false,
    canDeliver: opts.can ?? (() => true),
    deliver: (n, r) => delivered.push({ n, r }),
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

  it('close stops the scheduler', () => {
    const { assistant, store, timers } = setup();
    store.addReminder('timer', 'x', 1_100_000, 1_000_000);
    assistant.scheduler.start(1_000_000);
    expect(timers.some((x) => x.live)).toBe(true);
    assistant.close();
    expect(timers.every((x) => !x.live)).toBe(true);
  });

  describe('canDeliverReminder', () => {
    const clear = { busy: false, away: false, notificationState: 0 };
    it('delivers when nothing is in the way', () => expect(canDeliverReminder(clear)).toBe(true));
    it('holds during a user turn', () => expect(canDeliverReminder({ ...clear, busy: true })).toBe(false));
    it('holds while the user is away', () => expect(canDeliverReminder({ ...clear, away: true })).toBe(false));
    it('holds on a locked screen (QUNS 1)', () => expect(canDeliverReminder({ ...clear, notificationState: QUNS.notPresent })).toBe(false));
    it('does not hold for Windows quiet time (QUNS 6)', () => expect(canDeliverReminder({ ...clear, notificationState: QUNS.quietTime })).toBe(true));
  });
});
