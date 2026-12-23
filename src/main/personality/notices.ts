import { said } from '../../shared/personalities';
import type { Chattiness, Notice } from '../../shared/types';
import { PLAIN, type Words } from './words';

const KEY_HOLD_MS = 15_000;
const REMINDER_HOLD_MS = 12_000;

function fill(line: string, values: Record<string, string>): Notice {
  const { emotion, text } = said(line);
  return { emotion, text: text.replace(/\{([a-z]+)\}/g, (place, name: string) => values[name] ?? place) };
}

/** What she tells about herself and the program, always in the words of who she is now. */
export function createNotices(words: () => Words) {
  const own = (): Words['notices'] & typeof PLAIN => ({ ...PLAIN, ...words().notices });
  return {
    noVoice: () => fill(own().noVoice, {}),
    noEars: () => fill(own().noEars, {}),
    earsWaking: () => fill(own().earsWaking, {}),
    earsReady: (key: string | null) => (key ? fill(own().earsReady, { key }) : fill(own().earsReadyNoKey, {})),
    mic: () => fill(own().mic, {}),
    heardNothing: () => fill(own().heardNothing, {}),
    didntCatch: () => fill(own().didntCatch, {}),
    slowBrain: () => fill(own().slowBrain, {}),
    snooze: (on: boolean) => fill(on ? own().snoozeOn : own().snoozeOff, {}),
    chattiness: (c: Chattiness) => fill(own()[({ quiet: 'rarely', normal: 'sometimes', chatty: 'often' } as const)[c]], {}),
    alreadyHere: () => fill(own().alreadyHere, {}),
    memoryBroken: () => fill(own().memoryBroken, {}),
    characterBroken: () => fill(own().characterBroken, {}),
    noModel: () => fill(own().noModel, {}),
    oldBuild: () => fill(own().oldBuild, {}),
    keyPrompt: () => ({ ...fill(own().keyPrompt, {}), holdMs: KEY_HOLD_MS }),
    keyUnsupported: () => ({ ...fill(own().keyUnsupported, {}), holdMs: KEY_HOLD_MS }),
    keyTaken: (key: string) => fill(own().keyTaken, { key }),
    keySet: (key: string) => fill(own().keySet, { key }),
    keyUnsaved: (key: string) => fill(own().keyUnsaved, { key }),
    keyBusy: (key: string, kept: string | null) => (kept ? fill(own().keyBusy, { key, kept }) : fill(own().keyBusyNone, { key })),
    keyKept: (key: string | null) => (key ? fill(own().keyKept, { key }) : fill(own().keyNone, {})),
    keyFallback: (key: string, used: string) => fill(own().keyFallback, { key, used }),
    /** `missedAt`: it came due while nobody was there. */
    reminder(r: { kind: 'timer' | 'reminder'; text: string }, missedAt: string | null): Notice {
      // "tea timer" must not become "Your tea timer timer"
      const label = r.text.replace(/\s*\btimer\s*$/i, '').trim();
      const line = own().timer;
      const body = r.kind === 'reminder' ? fill(own().reminder, { text: r.text }) : fill(label === '' ? line.replace('{label} ', '') : line, { label });
      if (missedAt === null) return { ...body, holdMs: REMINDER_HOLD_MS };
      const missed = fill(own().missed, { time: missedAt });
      return { emotion: missed.emotion, text: `${missed.text} ${body.text}`, holdMs: REMINDER_HOLD_MS };
    }
  };
}

export type Notices = ReturnType<typeof createNotices>;
