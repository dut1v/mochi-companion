import { APP_EVENT_EXEMPT, type PcEvent } from './types';

export const APP_EXIT_POLLS = 2;
export const APP_REAPPEAR_MS = 600_000;

interface Entry {
  name: string; // latest spelling
  lastSeen: number; // last poll in which the app was present
  missing: number; // consecutive polls without it
  active: boolean; // false once an exit was reported
}

/** Turns running-app lists into app-start / app-exit events. No clock inside. */
export class AppTracker {
  private entries = new Map<string, Entry>();
  private baselined = false;

  update(apps: readonly string[], now: number): PcEvent[] {
    const present = new Map<string, string>();
    for (const app of apps) {
      const key = app.toLowerCase();
      if (!APP_EVENT_EXEMPT.includes(key)) present.set(key, app);
    }
    const events: PcEvent[] = [];
    const first = !this.baselined;
    this.baselined = true;

    for (const [key, name] of present) {
      const e = this.entries.get(key);
      if (!e) {
        this.entries.set(key, { name, lastSeen: now, missing: 0, active: true });
        if (!first) events.push({ kind: 'app-start', app: name });
        continue;
      }
      if (!e.active && now - e.lastSeen >= APP_REAPPEAR_MS) events.push({ kind: 'app-start', app: name });
      e.name = name;
      e.lastSeen = now;
      e.missing = 0;
      e.active = true;
    }
    for (const [key, e] of this.entries) {
      if (present.has(key)) continue;
      e.missing += 1;
      if (e.active && e.missing >= APP_EXIT_POLLS) {
        e.active = false;
        events.push({ kind: 'app-exit', app: e.name });
      }
    }
    return events;
  }
}
