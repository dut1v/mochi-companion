import type { DiaryView } from '../../../shared/types';

export type DiaryPage = DiaryView['pages'][number];

/** 'Wednesday, December 23'; the year is added when it is not `thisYear`. */
export function dayTitle(day: string, thisYear: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  const year = date.getUTCFullYear() === thisYear ? undefined : 'numeric';
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year, timeZone: 'UTC' }).format(date);
}

/** Where the diary is open. Number 0 is the cover, 1 the oldest page. */
export class Book {
  private at: number;

  constructor(private view: DiaryView) {
    this.at = view.pages.length;
  }

  get number(): number {
    return this.at;
  }
  get count(): number {
    return this.view.pages.length;
  }
  get page(): DiaryPage | null {
    return this.view.pages[this.at - 1] ?? null;
  }
  get waiting(): string | null {
    return this.view.waiting;
  }
  get canBack(): boolean {
    return this.at > 0;
  }
  get canForward(): boolean {
    return this.at < this.count;
  }

  /** false: already at that end. */
  turn(step: number): boolean {
    const to = Math.min(this.count, Math.max(0, this.at + step));
    if (to === this.at) return false;
    this.at = to;
    return true;
  }

  /** A page was added or torn out: the open page stays open; if it is gone, the next one (or the last) takes its place. */
  update(view: DiaryView): void {
    const open = this.page?.day;
    const wasEmpty = this.count === 0;
    this.view = view;
    if (open === undefined) {
      this.at = wasEmpty ? view.pages.length : 0;
      return;
    }
    const next = view.pages.findIndex((p) => p.day >= open);
    this.at = next === -1 ? view.pages.length : next + 1;
  }
}
