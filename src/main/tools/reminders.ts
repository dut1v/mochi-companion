import type { MemoryStore } from '../memory/memory-store';
import type { ToolDef } from './registry';

const FORMAT_ERROR = 'Use HH:MM or YYYY-MM-DD HH:MM.';
const MAX_AHEAD_MS = 365 * 86_400_000;

const pad = (n: number): string => String(n).padStart(2, '0');
const hhmm = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Local time: 'HH:MM' (today, or tomorrow if already past) or 'YYYY-MM-DD HH:MM'. */
export function parseReminderTime(at: string, now: Date): number | { error: string } {
  const s = at.trim();
  let m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (m) {
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h > 23 || min > 59) return { error: FORMAT_ERROR };
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, min);
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return { error: FORMAT_ERROR };
  const [y, mo, day, h, min] = m.slice(1).map(Number);
  const d = new Date(y, mo - 1, day, h, min);
  // a real calendar date: Date rolls 2026-02-30 over to March
  if (h > 23 || min > 59 || d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== day) return { error: FORMAT_ERROR };
  if (d.getTime() <= now.getTime()) return { error: 'That time is in the past.' };
  if (d.getTime() - now.getTime() > MAX_AHEAD_MS) return { error: 'That is more than a year away.' };
  return d.getTime();
}

/** 'HH:MM' for today, otherwise 'YYYY-MM-DD HH:MM'. */
export function formatDue(dueAt: number, now: Date): string {
  const d = new Date(dueAt);
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  return sameDay ? hhmm(d) : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hhmm(d)}`;
}

export function reminderTools(store: MemoryStore, onChange: () => void): ToolDef[] {
  return [
    {
      name: 'set_timer',
      description: 'Start a countdown for a number of minutes or seconds from now (Russian: таймер). seconds = minutes x 60.',
      params: {
        properties: {
          seconds: { type: 'integer', description: 'Seconds from now (1 to 604800).', minimum: 1, maximum: 604_800 },
          label: { type: 'string', description: 'Short label, e.g. "tea". Leave out the word timer.', maxLength: 60 },
        },
        required: ['seconds'],
      },
      async run(args, ctx) {
        const now = ctx.now();
        const dueAt = now + Number(args.seconds) * 1000;
        store.addReminder('timer', typeof args.label === 'string' && args.label ? args.label : 'timer', dueAt, now);
        onChange();
        return { ok: true, text: `Timer set for ${formatDue(dueAt, new Date(now))}.`, followUp: false };
      },
    },
    {
      name: 'set_reminder',
      description: 'Remind the user at a clock time (Russian: напомни). Example: at "21:00", text "call mom".',
      params: {
        properties: {
          at: { type: 'string', description: 'Clock time "HH:MM" like "21:00" (today, or tomorrow if already past), or "YYYY-MM-DD HH:MM" like "2026-12-24 09:30"', minLength: 4, maxLength: 20 },
          text: { type: 'string', description: 'What to remind about, short, e.g. "call mom"', minLength: 1, maxLength: 200 },
        },
        required: ['at', 'text'],
      },
      async run(args, ctx) {
        const now = ctx.now();
        const dueAt = parseReminderTime(String(args.at), new Date(now));
        if (typeof dueAt !== 'number') return { ok: false, text: dueAt.error, followUp: true };
        store.addReminder('reminder', String(args.text), dueAt, now);
        onChange();
        return { ok: true, text: `Reminder set for ${formatDue(dueAt, new Date(now))}.`, followUp: false };
      },
    },
    {
      name: 'list_reminders',
      description: 'List active timers and reminders.',
      params: { properties: {}, required: [] },
      async run(_args, ctx) {
        const now = new Date(ctx.now());
        const items = store.activeReminders();
        const text = items.length ? items.map((r) => `#${r.id} ${formatDue(r.dueAt, now)} — ${r.text}`).join('\n') : 'No reminders.';
        return { ok: true, text, followUp: true };
      },
    },
    {
      name: 'cancel_reminder',
      description: 'Cancel an active timer or reminder by its number.',
      params: { properties: { id: { type: 'integer', description: 'The #number from list_reminders.' } }, required: ['id'] },
      async run(args, ctx) {
        const id = Number(args.id);
        if (!store.completeReminder(id, ctx.now())) return { ok: false, text: `No active reminder #${id}.`, followUp: true };
        onChange();
        return { ok: true, text: `Cancelled #${id}.`, followUp: false };
      },
    },
  ];
}
