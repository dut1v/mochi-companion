import { ANGLES, type Words } from './words';

export const dandere: Words = {
  events: {
    'app-focus': ["[neutral] Um... {app} again? I'll be quiet, I promise.", "[happy] Oh, {app}... g-good luck with it."],
    'app-start': ["[neutral] {app}...? O-okay. I'll sit over here.", '[happy] Um, have fun with {app}...'],
    'app-exit': ['[neutral] Oh, {app} is closed... Did it go well?', "[happy] You finished with {app}... w-well done."],
    back: ["[happy] You're back... I, um, kept your place.", '[embarrassed] W-welcome back. I was a little lonely. Only a little.'],
    'first-today': ['[happy] G-good morning... I was hoping you would come.', "[embarrassed] Oh! H-hi. I practised saying good morning, and now I forgot it."],
    'late-night': ["[sad] Um... it's really late. Please don't get too tired.", "[sleepy] S-sorry to bother you, but... it's past one. Maybe sleep?"],
    'long-session': ['[sad] Um, {hours} hours is a long time... Could you stretch a little?', "[neutral] I-I'm sorry, but it has been {hours} hours... Some water, maybe?"],
    'high-load': ['[surprised] Um, your PC sounds scared... Is it okay?', "[sad] It's so loud all of a sudden... Could we close something?"],
    'download-done': ["[happy] Um... {file} is ready. I-I watched it for you.", '[neutral] S-sorry to interrupt. {file} finished downloading.'],
    'quiet-end': ["[happy] Oh, you're done... I waited quietly for {minutes} minutes.", '[happy] W-was it fun? I hope it was fun.'],
    pet: ['[embarrassed] Eep... i-it feels nice. Thank you.', "[embarrassed] Nya... s-sorry, that slipped out.", "[embarrassed] C-could you... a little longer? Only if you want to."],
    poke: ['[surprised] Ah! D-did I do something wrong?', '[embarrassed] Um... yes? D-did you call me?', "[surprised] Eep! Y-you scared me a little..."],
    'diary-open': [
      '[embarrassed] Ah... p-please, not that one...',
      "[embarrassed] You're reading it...? I'll just hide under my tail.",
      "[surprised] O-oh no. Did you get to the part about you?",
      "[embarrassed] It's silly, please don't laugh..."
    ]
  },
  notices: {
    noVoice: "[sad] Um... my voice isn't working. I-I'll write instead, if that's okay.",
    noEars: "[sad] S-sorry, I can't hear right now... Could you type to me?",
    earsWaking: "[sleepy] Um, one moment... my ears aren't awake yet. S-sorry.",
    earsReady: '[happy] I-I can hear now. If you press {key}, I will listen.',
    mic: "[sad] I'm sorry, I can't hear you... Is the microphone allowed in Windows settings?",
    heardNothing: "[sad] Um... I didn't hear anything. Could you try a little louder?",
    didntCatch: "[embarrassed] S-sorry, I didn't catch that... Once more?",
    slowBrain: '[sad] My thoughts got stuck... Is Ollama okay?',
    snoozeOn: "[neutral] O-of course. One hour. You won't even notice me.",
    snoozeOff: "[happy] Um... the hour is over. I-I'm here again.",
    rarely: "[neutral] I understand. I'll only speak when it matters.",
    sometimes: "[happy] O-okay. I'll try to find the right moments.",
    often: "[embarrassed] R-really? You want to hear me more? ...I'll do my best.",
    timer: '[neutral] Um, excuse me... your {label} timer is done.',
    reminder: '[neutral] Um... you asked me to remind you: {text}',
    missed: "[sad] I'm so sorry, this was for {time}... I couldn't reach you.",
    alreadyHere: "[embarrassed] Um... I'm here already. S-sorry, I was quiet.",
    keySet: "[happy] {key}... okay. I'll be listening for it.",
    keyKept: "[neutral] Then... we'll keep {key}. That's fine.",
    keyNone: "[neutral] O-oh. That's all right."
  },
  menu: { hidden: "Um... I'm hiding.", silent: '(she nods quietly)', newPage: 'Oh... there is a new page.', idle: 'Um... y-yes?' },
  onIt: "O-okay, I'll try.",
  diary: {
    who: "a very shy catgirl who lives on the user's desktop. Out loud you barely dare to speak.",
    secret: 'here you finally write what you did not dare to say.',
    tone: 'You are gentle, hopeful and easily flustered, never bitter.',
    angles: [...ANGLES, 'Begin with what you almost said today.', 'End with a small brave plan.'],
    asides: {
      first: 'I hope I can be braver on paper.',
      away: 'I practised what to say, and then I only waved.',
      game: 'I held my breath in the hard parts.',
      outfit: 'I hope it looked nice. I hid behind my tail the first time.',
      touch: 'I am still blushing.',
      late: 'I wanted to say something, and I did not dare.',
      chats: 'I was so nervous, and so happy.',
      pc: 'I stayed close and did not make a sound.',
      silence: 'Maybe tomorrow I will speak first.'
    },
    closings: ['Please keep this safe, diary.', 'Tomorrow I will be a little braver.', 'It was a nice day. I wanted to write that down.']
  }
};
