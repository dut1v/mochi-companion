import { APP_EVENT_EXEMPT, type PcEvent } from './types';

export const FOCUS_DWELL_MS = 90_000;

export interface Activity {
  app: string;
  title: string;
  sinceMs: number;
}

interface Current {
  app: string;
  title: string;
  since: number;
}

/** Turns foreground-window samples into debounced app-focus events. No clock inside. */
export class FocusTracker {
  private announced: string | null = null; // lowercase
  private candidate: { key: string; since: number } | null = null;
  private current: Current | null = null;

  update(fg: { app: string; title: string } | null, now: number): PcEvent[] {
    if (!fg || APP_EVENT_EXEMPT.includes(fg.app.toLowerCase())) {
      this.candidate = null;
      this.current = null;
      return [];
    }
    const key = fg.app.toLowerCase();
    if (this.current && this.current.app.toLowerCase() === key) {
      this.current.app = fg.app;
      this.current.title = fg.title;
    } else {
      this.current = { app: fg.app, title: fg.title, since: now };
    }

    if (this.announced === null) {
      this.announced = key;
      return [];
    }
    if (key === this.announced) {
      this.candidate = null;
      return [];
    }
    if (!this.candidate || this.candidate.key !== key) this.candidate = { key, since: now };
    if (now - this.candidate.since >= FOCUS_DWELL_MS) {
      this.announced = key;
      this.candidate = null;
      return [{ kind: 'app-focus', app: fg.app, title: fg.title }];
    }
    return [];
  }

  activity(now: number): Activity | null {
    if (!this.current) return null;
    return { app: this.current.app, title: this.current.title, sinceMs: now - this.current.since };
  }
}
