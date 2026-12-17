import type { SettingChange } from '../settings-file';
import type { Choice, Hardware, ItemState, ItemStatus, PlanItem, SetupPlan, SetupView } from '../../shared/setup-types';
import type { Parts, Progress } from './parts';
import { hasModel, planSetup, recommendChoice, type Installed } from './setup-plan';

export type { ItemState, ItemStatus, SetupView };

export interface SetupDeps {
  probe(): Promise<Hardware>;
  installed(): Promise<Installed>;
  parts: Parts;
  save(changes: SettingChange[]): void;
  onChange(v: SetupView): void;
  /** Ids, statuses and phases only: never error text (it can hold paths with the user's name). */
  log(line: string): void;
  /** Clock for the progress throttle (ms). Default Date.now. */
  now?(): number;
}

/** Progress reaches the window at most this often (ms): a download sends a chunk every few ms. */
const PROGRESS_EVERY_MS = 100;

/** True when Mochi cannot work as configured: no Ollama, her model is not pulled, or voice is on without the helper. */
export function needsSetup(i: Installed, s: { model: string; voiceEnabled: boolean }, helperFound: boolean): boolean {
  return i.ollamaExe === null || !hasModel(i.models, s.model) || (s.voiceEnabled && !helperFound);
}

/** First line of an error, short enough for the window. */
function shortError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  const line = text.split(/\r?\n/).find((l) => l.trim() !== '') ?? 'failed';
  return line.length > 300 ? `${line.slice(0, 297)}...` : line;
}

/**
 * Runs the first setup: checks the PC, plans the downloads and installs the missing parts one by one.
 * A failure stops the run; the next start() goes on from the first part that is not done.
 */
export class SetupService {
  private hardware: Hardware | null = null;
  private installedNow: Installed | null = null;
  private plan: SetupPlan | null = null;
  private choice: Choice = { chatModel: 'big', voice: true };
  private chosen = false;
  private running = false;
  /** A run finished without failure and the choice has not changed since: the window says "All set". */
  private completed = false;
  private items: (ItemState & { model?: string })[] = [];
  private ctl: AbortController | null = null;

  constructor(private readonly d: SetupDeps) {}

  view(): SetupView {
    // Finished only after a run: with nothing to download, Start applies the choice (voice off, another model).
    const finished = this.completed && this.items.length > 0 && this.items.every((i) => i.status === 'present' || i.status === 'done');
    return {
      hardware: this.hardware,
      plan: this.plan,
      choice: { ...this.choice },
      running: this.running,
      finished: !this.running && finished,
      items: this.items.map(({ model: _model, ...item }) => ({ ...item }))
    };
  }

  async check(): Promise<SetupView> {
    if (this.running) return this.view();
    const [hardware, installed] = await Promise.all([this.d.probe(), this.d.installed()]);
    this.hardware = hardware;
    // Start was pressed while this check ran: the run owns the parts list now.
    if (this.running) return this.view();
    this.installedNow = installed;
    if (!this.chosen) {
      this.choice = recommendChoice(hardware);
      this.chosen = true;
    }
    this.replan();
    return this.view();
  }

  setChoice(c: Choice): SetupView {
    if (this.running) return this.view();
    this.choice = { ...c };
    this.chosen = true;
    this.completed = false;
    this.replan();
    return this.view();
  }

  cancel(): void {
    this.ctl?.abort();
  }

  async start(): Promise<void> {
    const plan = this.plan;
    if (this.running || !plan || plan.blocked) return;
    this.running = true;
    this.completed = false;
    const ctl = new AbortController();
    this.ctl = ctl;
    this.emit();
    let failed = false;
    try {
      for (const item of this.items) {
        const planItem = plan.items.find((p) => p.id === item.id)!;
        if (item.status === 'present' || item.status === 'done') {
          // An already pulled model still becomes hers: the choice may differ from the settings.
          if (item.id === 'model' && item.status === 'present' && planItem.model) this.d.save([{ path: ['ollama', 'model'], value: planItem.model }]);
          continue;
        }
        Object.assign(item, { status: 'running', done: null, total: null, phase: '', error: null });
        this.emit();
        const now = this.d.now ?? Date.now;
        let lastProgress = -Infinity;
        try {
          await this.runPart(planItem, plan, (p) => {
            const phaseChanged = p.phase !== item.phase;
            Object.assign(item, { done: p.done, total: p.total, phase: p.phase });
            const t = now();
            if (phaseChanged || t - lastProgress >= PROGRESS_EVERY_MS) {
              lastProgress = t;
              this.emit();
            }
          }, ctl.signal);
          if (ctl.signal.aborted) throw new Error('cancelled');
          item.status = 'done';
          this.d.log(`[setup] ${item.id}: done`);
          if (item.id === 'model' && planItem.model) this.d.save([{ path: ['ollama', 'model'], value: planItem.model }]);
        } catch (err) {
          item.status = 'failed';
          item.error = ctl.signal.aborted ? 'cancelled' : shortError(err);
          this.d.log(`[setup] ${item.id}: failed${item.phase ? ` (${item.phase})` : ''}`);
          failed = true;
          break;
        } finally {
          this.emit();
        }
      }
      if (!failed) {
        this.d.save(
          this.choice.voice
            ? [
                { path: ['voice', 'enabled'], value: true },
                { path: ['voice', 'whisperModel'], value: plan.whisperModel }
              ]
            : [{ path: ['voice', 'enabled'], value: false }]
        );
        this.completed = true;
      }
    } finally {
      this.running = false;
      this.ctl = null;
      this.emit();
    }
  }

  private runPart(item: PlanItem, plan: SetupPlan, p: (s: Progress) => void, signal: AbortSignal): Promise<void> {
    const parts = this.d.parts;
    switch (item.id) {
      case 'ollama':
        return parts.installOllama(p, signal);
      case 'model':
        return parts.pullModel(item.model!, p, signal);
      case 'voice':
        return parts.installVoice(plan.nvidiaPackages, p, signal);
      case 'whisper-small':
        return parts.downloadWhisper('small', p, signal);
      case 'whisper-medium':
        return parts.downloadWhisper('medium', p, signal);
    }
  }

  /** New plan for the current PC, installed parts and choice; parts done in this session stay done. */
  private replan(): void {
    if (!this.hardware || !this.installedNow) return;
    const plan = planSetup(this.hardware, this.installedNow, this.choice);
    const before = this.items;
    this.plan = plan;
    this.items = plan.items.map((p) => {
      const prev = before.find((b) => b.id === p.id && b.model === p.model);
      const base = { id: p.id, done: null, total: null, phase: '', error: null, model: p.model };
      if (p.present) return { ...base, status: 'present' as const };
      if (prev && (prev.status === 'done' || prev.status === 'failed')) return { ...prev };
      return { ...base, status: 'waiting' as const };
    });
    this.emit();
  }

  private emit(): void {
    this.d.onChange(this.view());
  }
}
