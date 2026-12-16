import type { Chattiness, Notice } from './types';

export const NOTICE_NO_VOICE: Notice = { emotion: 'sad', text: "My voice isn't working right now... I'll just type, okay?" };
export const NOTICE_NO_EARS: Notice = { emotion: 'sad', text: "My ears aren't working right now. Type to me instead, dummy." };
export const NOTICE_EARS_WAKING: Notice = { emotion: 'sleepy', text: 'Hold on, my ears are still waking up...' };
export function noticeEarsReady(hotkey: string | null): Notice {
  return { emotion: 'happy', text: hotkey ? `My ears work now. Press ${hotkey} and talk.` : 'My ears work now.' };
}
export const NOTICE_MEMORY_BROKEN: Notice = {
  emotion: 'annoyed',
  text: "My memory notebook is broken. I'll forget everything when I close, dummy."
};
export const NOTICE_CHARACTER_BROKEN: Notice = {
  emotion: 'annoyed',
  text: "My character file is broken, so I'm acting on autopilot. Fix config/character.md, dummy."
};
export const NOTICE_NO_MODEL: Notice = {
  emotion: 'sad',
  text: 'No brain model is set in my settings. Run the setup again, okay?'
};
export const NOTICE_MIC: Notice = { emotion: 'sad', text: "I can't hear you... Is the microphone allowed in Windows settings?" };
export function noticeHotkeyTaken(hotkey: string): Notice {
  return {
    emotion: 'annoyed',
    text: `Something else took ${hotkey}, so I can't listen. Right-click me and pick Change hotkey…, dummy.`
  };
}
export const NOTICE_HOTKEY_PROMPT: Notice = { emotion: 'neutral', text: 'Press the new key… (Esc to cancel)', holdMs: 15000 };
export const NOTICE_HOTKEY_UNSUPPORTED: Notice = {
  emotion: 'annoyed',
  text: "I can't use that one. Try an F-key, ` or Ctrl/Alt + a key. (Esc to cancel)",
  holdMs: 15000
};
export function noticeHotkeySet(hotkey: string): Notice {
  return { emotion: 'happy', text: `Fine. Press ${hotkey} when you want me to listen.` };
}
export function noticeHotkeySetUnsaved(hotkey: string): Notice {
  return {
    emotion: 'annoyed',
    text: `Fine, ${hotkey} works for now, but I couldn't save it. Check config/settings.json, dummy.`
  };
}
export function noticeHotkeyBusy(wanted: string, kept: string | null): Notice {
  return {
    emotion: 'annoyed',
    text: kept ? `Something else took ${wanted}. I'm keeping ${kept}.` : `Something else took ${wanted}. Pick another one, dummy.`
  };
}
export function noticeHotkeyKept(kept: string | null): Notice {
  return { emotion: 'neutral', text: kept ? `Fine, I'm keeping ${kept}.` : 'Fine, never mind.' };
}
export function noticeHotkeyFallback(wanted: string, used: string): Notice {
  return {
    emotion: 'annoyed',
    text: `Something else took ${wanted}, so I'm listening on ${used} instead. Right-click me to change it.`
  };
}
export const NOTICE_HEARD_NOTHING: Notice = {
  emotion: 'annoyed',
  text: "Hmph, I didn't hear anything. Try again, a little louder."
};
export const DIDNT_CATCH = "Huh? I didn't catch that. Speak up, dummy.";
export const SLOW_BRAIN = "My head is stuck... Is Ollama okay?";
export const NOTICE_SNOOZE_ON: Notice = { emotion: 'sleepy', text: "Fine, I'll be quiet for an hour. Don't miss me." };
export const NOTICE_SNOOZE_OFF: Notice = { emotion: 'neutral', text: "Okay, I'm back. Try not to bore me." };
export function noticeChattiness(c: Chattiness): Notice {
  if (c === 'quiet') return { emotion: 'annoyed', text: "Fine. I'll keep my comments to myself... mostly." };
  if (c === 'normal') return { emotion: 'neutral', text: "Normal it is. Don't get used to it." };
  return { emotion: 'happy', text: 'You want to hear more from me? H-hmph. Fine.' };
}
export function noticeReminder(r: { kind: 'timer' | 'reminder'; text: string }, missedAt: string | null): Notice {
  // "tea timer" must not become "Your tea timer timer"
  const label = r.text.replace(/\s*\btimer\s*$/i, '').trim();
  const body =
    r.kind === 'timer'
      ? label === ''
        ? 'Hey! Your timer is done.'
        : `Hey! Your ${label} timer is done.`
      : `Hey, you asked me to remind you: ${r.text}`;
  return { emotion: 'annoyed', text: missedAt ? `You missed this at ${missedAt}, dummy. ${body}` : body, holdMs: 12_000 };
}
export const NOTICE_OLD_BUILD: Notice = {
  emotion: 'annoyed',
  text: "I couldn't update myself, so I'm running an old version. Run the setup again, dummy."
};
export const NOTICE_ALREADY_HERE: Notice = { emotion: 'annoyed', text: "I'm already here, dummy." };
