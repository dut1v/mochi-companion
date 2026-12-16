import { describe, expect, it, vi } from 'vitest';
import { openMemoryStore } from '../memory/memory-store';
import { noticeReminder } from '../../shared/notices';
import { formatDue, parseReminderTime, reminderTools } from './reminders';
import { ToolRegistry } from './registry';

const DAY = 86_400_000;

describe('parseReminderTime', () => {
  const now = new Date(2026, 11, 12, 18, 0);
  it('parses times', () => {
    expect(parseReminderTime('19:30', now)).toBe(new Date(2026, 11, 12, 19, 30).getTime());
    expect(parseReminderTime('17:00', now)).toBe(new Date(2026, 11, 13, 17, 0).getTime());
    expect(parseReminderTime('18:00', now)).toBe(new Date(2026, 11, 13, 18, 0).getTime());
    expect(parseReminderTime('2026-12-14 09:05', now)).toBe(new Date(2026, 11, 14, 9, 5).getTime());
    expect(parseReminderTime('2026-12-11 10:00', now)).toEqual({ error: 'That time is in the past.' });
    expect(parseReminderTime('soon', now)).toEqual({ error: 'Use HH:MM or YYYY-MM-DD HH:MM.' });
  });
  it('rejects out-of-range values and unreal dates', () => {
    const fmt = { error: 'Use HH:MM or YYYY-MM-DD HH:MM.' };
    expect(parseReminderTime('24:00', now)).toEqual(fmt);
    expect(parseReminderTime('12:60', now)).toEqual(fmt);
    expect(parseReminderTime('2026-02-30 10:00', now)).toEqual(fmt);
    expect(parseReminderTime('2027-13-01 10:00', now)).toEqual(fmt);
    expect(parseReminderTime('2027-01-01 25:00', now)).toEqual(fmt);
  });
  it('rejects more than a year ahead', () => {
    expect(parseReminderTime('2028-12-12 10:00', now)).toEqual({ error: 'That is more than a year away.' });
  });
});

describe('formatDue', () => {
  it('shows HH:MM today and the date otherwise', () => {
    const now = new Date(2026, 11, 12, 18, 0);
    expect(formatDue(new Date(2026, 11, 12, 9, 5).getTime(), now)).toBe('09:05');
    expect(formatDue(new Date(2026, 11, 13, 9, 5).getTime(), now)).toBe('2026-12-13 09:05');
  });
});

describe('reminder tools', () => {
  const NOW = new Date(2026, 11, 12, 18, 0).getTime();
  function setup() {
    const store = openMemoryStore(':memory:', () => {});
    const onChange = vi.fn();
    const registry = new ToolRegistry(reminderTools(store, onChange), () => {});
    const ctx = { signal: new AbortController().signal, now: () => NOW };
    return { store, onChange, call: (name: string, args: Record<string, unknown>) => registry.call({ name, args }, ctx) };
  }

  it('stores, lists and cancels reminders', async () => {
    const { store, onChange, call } = setup();
    expect(await call('list_reminders', {})).toMatchObject({ ok: true, text: 'No reminders.', followUp: true });

    const t = await call('set_timer', { seconds: 300, label: 'tea' });
    expect(t).toEqual({ ok: true, text: 'Timer set for 18:05.', followUp: false });
    const r = await call('set_reminder', { at: '2026-12-13 09:00', text: 'call mom' });
    expect(r).toEqual({ ok: true, text: 'Reminder set for 2026-12-13 09:00.', followUp: false });
    expect(onChange).toHaveBeenCalledTimes(2);

    const active = store.activeReminders();
    expect(active.map((a) => [a.kind, a.text, a.dueAt, a.createdAt])).toEqual([
      ['timer', 'tea', NOW + 300_000, NOW],
      ['reminder', 'call mom', new Date(2026, 11, 13, 9, 0).getTime(), NOW],
    ]);
    const list = await call('list_reminders', {});
    expect(list.text).toBe(`#${active[0].id} 18:05 — tea\n#${active[1].id} 2026-12-13 09:00 — call mom`);

    expect(await call('cancel_reminder', { id: active[0].id })).toMatchObject({ ok: true, followUp: false });
    expect(onChange).toHaveBeenCalledTimes(3);
    expect(store.activeReminders()).toHaveLength(1);
    expect(await call('cancel_reminder', { id: active[0].id })).toMatchObject({
      ok: false,
      text: `No active reminder #${active[0].id}.`,
      followUp: true,
    });
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('an unlabeled timer is called timer', async () => {
    const { store, call } = setup();
    await call('set_timer', { seconds: 60 });
    expect(store.activeReminders()[0].text).toBe('timer');
  });

  it('refuses bad times and does not store them', async () => {
    const { store, onChange, call } = setup();
    expect(await call('set_reminder', { at: 'soon', text: 'x' })).toMatchObject({
      ok: false,
      text: 'Use HH:MM or YYYY-MM-DD HH:MM.',
      followUp: true,
    });
    expect(await call('set_reminder', { at: '2026-12-11 10:00', text: 'x' })).toMatchObject({ ok: false, text: 'That time is in the past.' });
    expect(await call('set_reminder', { at: '2028-01-01 10:00', text: 'x' })).toMatchObject({
      ok: false,
      text: 'That is more than a year away.',
    });
    expect(store.activeReminders()).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('bounds timer seconds through the schema', async () => {
    const { store, call } = setup();
    expect((await call('set_timer', { seconds: 0 })).ok).toBe(false);
    expect((await call('set_timer', { seconds: 604_801 })).ok).toBe(false);
    expect((await call('set_timer', { seconds: 604_800 })).ok).toBe(true);
    expect(store.activeReminders()).toHaveLength(1);
    expect(DAY * 7).toBe(604_800_000);
  });
});

describe('notice texts', () => {
  it('the three wordings', () => {
    expect(noticeReminder({ kind: 'timer', text: 'tea' }, null)).toEqual({
      emotion: 'annoyed',
      text: 'Hey! Your tea timer is done.',
      holdMs: 12_000,
    });
    expect(noticeReminder({ kind: 'timer', text: 'timer' }, null).text).toBe('Hey! Your timer is done.');
    expect(noticeReminder({ kind: 'timer', text: 'tea timer' }, null).text).toBe('Hey! Your tea timer is done.');
    expect(noticeReminder({ kind: 'timer', text: 'Timer' }, null).text).toBe('Hey! Your timer is done.');
    expect(noticeReminder({ kind: 'reminder', text: 'call mom' }, null).text).toBe('Hey, you asked me to remind you: call mom');
    expect(noticeReminder({ kind: 'reminder', text: 'call mom' }, '09:00').text).toBe(
      'You missed this at 09:00, dummy. Hey, you asked me to remind you: call mom',
    );
    expect(noticeReminder({ kind: 'timer', text: 'tea' }, '09:00').text).toBe('You missed this at 09:00, dummy. Hey! Your tea timer is done.');
  });
});
