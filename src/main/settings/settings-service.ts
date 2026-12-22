import type { Chattiness, SaveResult, Settings, SettingsField, SettingsForm } from '../../shared/types';
import type { SettingChange } from '../settings-file';
import { FIELD_PATHS, RESTART_FIELDS, formOf, validatePatch } from './settings-patch';

export interface SettingsServiceDeps {
  /** The live object: changed in place. */
  settings: Settings;
  root: string;
  save(changes: SettingChange[]): void;
  checkVrm(fullPath: string): string | null;
  /** This copy has the drawn body. */
  live2dAvailable(): boolean;
  autostart: { get(): boolean; set(on: boolean): void };
  apply: { chattiness(c: Chattiness): void; /** The overlay must load her again. */ bodyChanged(): void };
  log(l: string): void;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  }
  if (typeof a === 'object' && typeof b === 'object' && a !== null && b !== null) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return (
      ka.length === kb.length &&
      ka.every(
        (k) =>
          Object.prototype.hasOwnProperty.call(b, k) &&
          sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])
      )
    );
  }
  return a === b;
}

export class SettingsService {
  constructor(private readonly deps: SettingsServiceDeps) {}

  form(): SettingsForm {
    return formOf(this.deps.settings, this.deps.autostart.get());
  }

  save(input: unknown): SaveResult {
    const d = this.deps;
    const drawn = d.live2dAvailable();
    const checked = validatePatch(input, d.root, d.checkVrm, drawn);
    if (!checked.ok) return { ok: false, errors: checked.errors };

    const current = this.form();
    const patch = checked.patch as Record<string, unknown>;
    const changed = (Object.keys(patch) as SettingsField[]).filter((f) => !sameValue(patch[f], current[f]));
    if (changed.length === 0) return { ok: true, restartNeeded: false };

    const fileFields = changed.filter((f): f is Exclude<SettingsField, 'autostart'> => f !== 'autostart');
    if (fileFields.length > 0) {
      const changes: SettingChange[] = fileFields.map((f) => ({ path: FIELD_PATHS[f], value: patch[f] }));
      try {
        d.save(changes);
      } catch (err) {
        return {
          ok: false,
          errors: {},
          message: `Couldn't write config/settings.json: ${(err as Error).message}. Nothing was changed.`
        };
      }
      for (const { path, value } of changes) {
        const target = d.settings as unknown as Record<string, unknown>;
        if (path.length === 1) target[path[0]] = value;
        else (target[path[0]] as Record<string, unknown>)[path[1]] = value;
      }
    }

    if (changed.includes('chattiness')) d.apply.chattiness(d.settings.events.chattiness);
    // Another VRM matters only while the 3D body is what she wears.
    const wears3d = d.settings.body === 'vrm' || !drawn;
    if (changed.includes('body') || (changed.includes('vrmPath') && wears3d)) d.apply.bodyChanged();

    let warning: string | undefined;
    if (changed.includes('autostart')) {
      try {
        d.autostart.set(patch.autostart as boolean);
      } catch (err) {
        warning = `Saved, but Windows didn't accept the autostart change: ${(err as Error).message}`;
      }
    }

    d.log(`[settings] saved: ${changed.join(', ')}`);
    const restartNeeded = changed.some((f) => RESTART_FIELDS.includes(f));
    return warning === undefined ? { ok: true, restartNeeded } : { ok: true, restartNeeded, warning };
  }
}
