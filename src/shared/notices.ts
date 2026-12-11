import type { Notice } from './types';

export const NOTICE_NO_VOICE: Notice = { emotion: 'sad', text: "My voice isn't working right now... I'll just type, okay?" };
export const NOTICE_NO_EARS: Notice = { emotion: 'sad', text: "My ears aren't working right now. Type to me instead, dummy." };
export const NOTICE_EARS_WAKING: Notice = { emotion: 'sleepy', text: 'Hold on, my ears are still waking up...' };
export const NOTICE_MIC: Notice = { emotion: 'sad', text: "I can't hear you... Is the microphone allowed in Windows settings?" };
export function noticeHotkeyTaken(hotkey: string): Notice {
  return {
    emotion: 'annoyed',
    text: `Something else took ${hotkey}, so I can't listen. Change "hotkey" in config/settings.json, dummy.`
  };
}
export const DIDNT_CATCH = "Huh? I didn't catch that. Speak up, dummy.";
