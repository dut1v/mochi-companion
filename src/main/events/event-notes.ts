import { appLabel, cleanTitle, type PcEvent } from './types';

const min = (ms: number): number => Math.round(ms / 60000);

/** Short English note about a PC event, handed to the local model as the turn's prompt. */
export function eventNote(e: PcEvent): string {
  switch (e.kind) {
    case 'app-focus': {
      const label = appLabel(e.app);
      const clean = cleanTitle(e.title);
      const title = clean ? ` ("${clean}")` : '';
      return `The user switched to ${label}${title} and has stayed there for a while.`;
    }
    case 'app-start':
      return `The user just opened ${appLabel(e.app)}.`;
    case 'app-exit':
      return `The user just closed ${appLabel(e.app)}.`;
    case 'back':
      return `The user came back to the computer after ${min(e.awayMs)} minutes away.`;
    case 'first-today':
      return 'The user just sat down at the computer for the first time today. Greet them.';
    case 'late-night':
      return 'It is late at night and the user is still at the computer.';
    case 'long-session':
      return `The user has been at the computer for ${e.hours} hours without a break.`;
    case 'high-load':
      return e.what === 'cpu'
        ? "The computer's processor has been at full load for over a minute."
        : 'The computer is almost out of memory.';
    case 'download-done':
      return `A download just finished: "${e.file}".`;
    case 'quiet-end':
      return `The user just finished a fullscreen game or video after ${min(e.ms)} minutes.`;
    case 'diary-open':
      return 'The user just opened your secret diary and is reading it. You notice. React in one short flustered line and insist it is only research.';
    case 'pet':
      return 'The user is petting your head.';
    case 'poke':
      return `The user poked you on the ${e.where}.${e.count > 1 ? ` That's ${e.count} times in a minute.` : ''}`;
  }
}
