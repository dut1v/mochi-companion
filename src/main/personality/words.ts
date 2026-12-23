import type { FactKind } from '../diary/day-facts';
import type { EventKind } from '../events/types';

/** What she tells about herself and the program. Lines are "[mood] words"; {places} are filled in. */
export interface NoticeWords {
  noVoice: string;
  noEars: string;
  earsWaking: string;
  earsReady: string; // {key}
  mic: string;
  heardNothing: string;
  didntCatch: string;
  slowBrain: string;
  snoozeOn: string;
  snoozeOff: string;
  rarely: string;
  sometimes: string;
  often: string;
  timer: string; // {label}: may be empty, then the space after it goes too
  reminder: string; // {text}
  missed: string; // {time}: said before the timer or the reminder
  alreadyHere: string;
  keySet: string; // {key}
  keyKept: string; // {key}
  keyNone: string;
}

/** Rare messages about something broken: plain words for everyone, a personality may put them in her own way. */
export const PLAIN = {
  earsReadyNoKey: '[happy] My ears work now.',
  memoryBroken: "[sad] My memory notebook is broken. I'll forget everything when I close.",
  characterBroken: "[sad] My character file is broken, so I'm acting on autopilot. Fix config/character.md, please.",
  noModel: '[sad] No brain model is set in my settings. Run the setup again, okay?',
  oldBuild: "[sad] I couldn't update myself, so I'm running an old version. Run the setup again, please.",
  keyPrompt: '[neutral] Press the new key… (Esc to cancel)',
  keyUnsupported: "[neutral] I can't use that one. Try an F-key, ` or Ctrl/Alt + a key. (Esc to cancel)",
  keyTaken: "[sad] Something else took {key}, so I can't listen. Pick another key in my Settings.",
  keyUnsaved: "[sad] {key} works for now, but I couldn't save it. Check config/settings.json.",
  keyBusy: "[neutral] Something else took {key}. I'm keeping {kept}.",
  keyBusyNone: '[neutral] Something else took {key}. Pick another one.',
  keyFallback: "[neutral] Something else took {key}, so I'm listening on {used} instead. You can change it in my Settings."
};

/** Everything she says without the model, and how she writes her diary. */
export interface Words {
  events: Record<EventKind, readonly string[]>;
  notices: NoticeWords & Partial<typeof PLAIN>;
  /** Her line at the top of the menu. */
  menu: { hidden: string; silent: string; newPage: string; idle: string };
  /** What she says while a tool is at work. */
  onIt: string;
  diary: {
    /** "You are Mochi, …" */
    who: string;
    /** "nobody reads it, so …" */
    secret: string;
    tone: string;
    /** One a day, so that two pages in a row do not sound alike. */
    angles: readonly string[];
    /** For a page the model could not write: said after a fact, and at the end. */
    asides: Record<Exclude<FactKind, 'second'>, string>;
    closings: readonly string[];
  };
}

export const ANGLES: readonly string[] = [
  'Begin in the middle of a thought.',
  'Begin with the smallest detail in the facts.',
  'Begin with something you would never say out loud.',
  'End with what you secretly hope for tomorrow.',
  'Begin with a question to yourself.'
];
