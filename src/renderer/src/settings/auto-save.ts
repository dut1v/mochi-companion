import type { SaveResult, SettingsField, SettingsForm, SettingsPatch } from '../../../shared/types';
import { sameValue } from './form-values';

export interface SaveState {
  status: 'idle' | 'saved' | 'failed';
  errors: Partial<Record<SettingsField, string>>;
  /** What went wrong, or a warning about what was saved. */
  message: string;
  /** Something saved here works only after a restart. */
  restartNeeded: boolean;
}

/** Saves every field by itself as soon as it changes: a wrong one never holds back the others. */
export class AutoSave {
  state: SaveState = { status: 'idle', errors: {}, message: '', restartNeeded: false };
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly send: (p: SettingsPatch) => Promise<SaveResult>,
    /** What is saved now. */
    public form: SettingsForm,
    private readonly onChange: () => void
  ) {}

  set<F extends SettingsField>(field: F, value: SettingsForm[F]): Promise<void> {
    this.queue = this.queue.then(() => this.save(field, value));
    return this.queue;
  }

  /** The settings as they are now: the menu may have changed them. Returns the fields to show again. */
  rebase(now: SettingsForm): SettingsField[] {
    const changed = (Object.keys(now) as SettingsField[]).filter((f) => !(f in this.state.errors) && !sameValue(now[f], this.form[f]));
    this.form = { ...now };
    return changed;
  }

  private async save<F extends SettingsField>(field: F, value: SettingsForm[F]): Promise<void> {
    const { [field]: had, ...errors } = this.state.errors as Record<string, string>;
    if (sameValue(this.form[field], value)) {
      if (had !== undefined) this.show({ status: 'idle', errors, message: '' });
      return;
    }
    let r: SaveResult;
    try {
      r = await this.send({ [field]: value } as SettingsPatch);
    } catch {
      r = { ok: false, errors: {}, message: 'Could not save.' };
    }
    if (r.ok) {
      this.form = { ...this.form, [field]: value };
      this.show({ status: Object.keys(errors).length > 0 ? 'failed' : 'saved', errors, message: r.warning ?? '', restartNeeded: this.state.restartNeeded || r.restartNeeded });
    } else this.show({ status: 'failed', errors: { ...errors, ...r.errors }, message: r.message ?? '' });
  }

  private show(s: Partial<SaveState>): void {
    this.state = { ...this.state, ...s };
    this.onChange();
  }
}
