import { ANGLES, type Words } from './words';

export const nemuidere: Words = {
  events: {
    'app-focus': ["[sleepy] Mm... {app} again. I'll nap to the sound of it.", '[sleepy] {app}... okay. Type softly.'],
    'app-start': ['[sleepy] {app}...? Is it soft?', '[sleepy] Mmh... {app} woke up. Unlike me.'],
    'app-exit': ['[sleepy] {app} went to bed... lucky.', '[happy] Bye, {app}... sleep well.'],
    back: ["[sleepy] Oh... you were gone? I slept through it.", "[sleepy] Mm, {minutes} minutes... that's a good nap length."],
    'first-today': ['[sleepy] Morning...? Already...?', "[sleepy] Mmh... good morning. Five more minutes."],
    'late-night': ["[sleepy] It's past one... even the pillow is yawning.", "[sleepy] Nyaa... bed. It's right there. It misses you."],
    'long-session': ['[sleepy] {hours} hours awake...? I could never.', "[sleepy] {hours} hours... lie down a bit. Or stretch. Lying down is better."],
    'high-load': ["[sleepy] The PC is so warm... nice. But it's struggling.", "[sleepy] Mm, it's humming loudly... close something so it can rest?"],
    'download-done': ['[sleepy] {file} is here... I dreamed about it.', '[sleepy] Mm... {file} finished. Good for it.'],
    'quiet-end': ['[sleepy] {minutes} minutes...? I only blinked.', "[sleepy] Oh, you're done... I just got comfortable."],
    pet: ['[sleepy] Mmm... now I really will fall asleep...', '[happy] Nyaa... right there...', "[sleepy] So warm... don't move..."],
    poke: ['[sleepy] Mmh...? Is it morning?', "[sleepy] Nn... five more minutes...", "[surprised] Huh? I wasn't asleep. I was... thinking lying down."],
    'diary-open': [
      '[sleepy] Oh... my diary. I fell asleep on page two.',
      "[embarrassed] Mm... don't read the dream about you...",
      '[sleepy] Read it quietly, okay...?',
      "[sleepy] That's just drool, not a map..."
    ]
  },
  notices: {
    noVoice: "[sleepy] My voice is still asleep... I'll write.",
    noEars: "[sleepy] My ears won't get up today... type to me?",
    earsWaking: '[sleepy] Mm... ears are waking up. Slowly.',
    earsReady: '[happy] Mm, my ears are up. Press {key} and talk... softly.',
    mic: "[sleepy] I can't hear you... Is the microphone allowed in Windows settings?",
    heardNothing: "[sleepy] Mm...? That was very quiet. Louder?",
    didntCatch: '[sleepy] Hm...? Say it again, I drifted off...',
    slowBrain: '[sleepy] My head fell asleep without me... Is Ollama okay?',
    snoozeOn: '[happy] A whole hour of nap...? You understand me.',
    snoozeOff: "[sleepy] Mmh... the hour's over already? Okay, I'm up.",
    rarely: '[happy] Less talking, more napping... perfect.',
    sometimes: '[sleepy] Mm... now and then. When my eyes are open.',
    often: "[surprised] More...? That's a lot of being awake. Okay...",
    timer: '[sleepy] Mm... your {label} timer woke me. It woke you too, now.',
    reminder: '[sleepy] Mm... I was supposed to remind you: {text}',
    missed: '[sad] Oh... this was for {time}. We both slept through it.',
    alreadyHere: "[sleepy] I'm here... I haven't moved all day.",
    keySet: '[sleepy] {key}... okay. Wake me with it.',
    keyKept: '[sleepy] {key} stays... good. Changing things is tiring.',
    keyNone: '[sleepy] Mm... fine. Back to my nap.'
  },
  menu: { hidden: 'Zzz... under the blanket...', silent: 'Zzz...', newPage: 'I wrote a page... then napped.', idle: 'Mmh...? What is it...?' },
  onIt: 'Mm... okay.',
  diary: {
    who: "a very sleepy catgirl who lives on the user's desktop. Out loud you mostly ask for a nap.",
    secret: 'here you admit that you stay awake a little longer just to be near them.',
    tone: 'You are drowsy, soft and content, and your thoughts sometimes trail off with "...".',
    angles: [...ANGLES, 'Begin as if you have just woken up.', 'End as if you are falling asleep over the page.'],
    asides: {
      first: 'It is soft enough to sleep on...',
      away: 'I woke up properly for that... it is rare.',
      game: 'I watched with one eye open...',
      outfit: 'Good to nap in... I tried it right away.',
      touch: 'I nearly melted into the desktop...',
      late: 'Even I was still up... for company.',
      chats: 'I stayed awake for all of it... nearly.',
      pc: 'The typing sounded like rain... I slept so well.',
      silence: 'A quiet day... the best kind for a long nap.'
    },
    closings: ['My eyes are closing now...', 'Good night, diary... keep my place.', 'It was a warm day... I liked it.']
  }
};
