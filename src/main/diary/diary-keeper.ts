import type { ChatFn, DiaryView } from '../../shared/types';
import { dayFacts, type Fact } from './day-facts';
import type { DiaryStore } from './diary-store';
import { cleanPage, PAGE_MAX, pageMessages, pageProblem, plainPage, type DiaryVoice } from './page-text';

export const WRITE_TIMEOUT_MS = 60_000;
/** Pause after the model failed. */
export const RETRY_MS = 600_000;
const TRIES = 3;

export interface DiaryKeeperDeps {
  store: DiaryStore;
  chat: ChatFn;
  /** The key of the running day ('YYYY-MM-DD', it begins at 05:00). */
  today(): string;
  now(): number;
  /** The model is loaded and nothing else is going on. */
  canWrite(): Promise<boolean>;
  /** How she writes: as who she is now. */
  voice(): DiaryVoice;
  /** A page was added. */
  onPage?(): void;
  log(line: string): void;
}

/** Writes one page for every finished day that has something in it, and shows, tears and forgets pages. */
export class DiaryKeeper {
  private writing = false;
  private retryAt = -Infinity;
  private epoch = 0; // goes up when the diary is cleared: a page written before that is dropped
  private abort: AbortController | null = null;

  constructor(private readonly deps: DiaryKeeperDeps) {}

  /** Called every minute. Writes at most one page. Never throws. */
  async writeDue(): Promise<void> {
    if (this.writing || this.deps.now() < this.retryAt) return;
    this.writing = true;
    try {
      const epoch = this.epoch;
      const due = this.due(true);
      if (due && (await this.deps.canWrite()) && epoch === this.epoch) await this.write(due.day, due.facts);
    } catch {
      this.retryAt = this.deps.now() + RETRY_MS;
      this.deps.log('[diary] the model did not write a page, trying again later'); // no message: it could hold her text
    } finally {
      this.writing = false;
    }
  }

  view(): DiaryView {
    return { pages: this.deps.store.pages(), waiting: this.due(false)?.day ?? null, persistent: this.deps.store.persistent };
  }

  /** There is a page the user has not had open yet. */
  get newPage(): boolean {
    return this.newest() > (this.deps.store.readTo ?? '');
  }

  /** What the diary window shows: from now on its pages are not new. */
  read(): DiaryView {
    if (this.newPage) this.deps.store.readTo = this.newest();
    return this.view();
  }

  private newest(): string {
    return this.deps.store.pages().at(-1)?.day ?? '';
  }

  tear(day: string): DiaryView {
    if (this.deps.store.tear(day)) this.deps.store.flush();
    return this.view();
  }

  /** Drops a page she is writing right now; the day waits. */
  pause(): void {
    this.abort?.abort();
  }

  clear(): void {
    this.epoch++;
    this.pause();
    this.deps.store.clear();
    this.deps.store.flush();
  }

  /** She may say something when the diary is opened: once a day, and only if there is a page to read. */
  shouldCatch(): boolean {
    return this.deps.store.peekedOn !== this.deps.today() && this.deps.store.pages().length > 0;
  }

  caught(): void {
    this.deps.store.peekedOn = this.deps.today();
  }

  /** The oldest finished day without a page. `close`: days with nothing to tell are closed on the way. */
  private due(close: boolean): { day: string; facts: Fact[] } | null {
    const { store } = this.deps;
    const today = this.deps.today();
    const open = [...store.days()].filter(([day, t]) => day < today && !t.closed).map(([day]) => day).sort();
    for (const day of open) {
      const facts = dayFacts(day, store);
      if (facts.length > 0) return { day, facts };
      if (close) store.closeDay(day);
    }
    return null;
  }

  private async write(day: string, facts: Fact[]): Promise<void> {
    const epoch = this.epoch;
    let text: string | null = null;
    for (let i = 0; i < TRIES && text === null; i++) {
      const page = cleanPage(await this.ask(day, facts));
      if (epoch !== this.epoch) return;
      if (page === '') throw new Error('empty');
      const problem = pageProblem(page, facts);
      if (problem === null) text = page;
      else this.deps.log(`[diary] a page was not accepted: ${problem}`);
    }
    this.deps.store.addPage(day, text ?? plainPage(day, facts, this.deps.voice()));
    this.deps.store.flush();
    this.deps.log(`[diary] page for ${day} written (${facts.length} facts${text === null ? ', without the model' : ''})`);
    this.deps.onPage?.();
  }

  private async ask(day: string, facts: Fact[]): Promise<string> {
    const abort = new AbortController();
    this.abort = abort;
    const timer = setTimeout(() => abort.abort(), WRITE_TIMEOUT_MS);
    let text = '';
    try {
      for await (const chunk of this.deps.chat(pageMessages(day, facts, this.deps.voice()), abort.signal)) {
        if (abort.signal.aborted) break;
        if (chunk.type === 'text') text += chunk.delta;
        if (text.length > PAGE_MAX * 2) break; // far too long: refused below
      }
    } finally {
      clearTimeout(timer);
      this.abort = null;
    }
    return abort.signal.aborted ? '' : text;
  }
}
