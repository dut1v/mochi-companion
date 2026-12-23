import { BUILT_IN, PERSONALITIES, helloOf, type Personality } from '../../../shared/personalities';
import type { Faces } from '../../../shared/types';
import { step } from '../outfits/grid';

const span = (tag: 'b' | 'small' | 'q', text: string): HTMLElement => {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
};

/** Who she can be: a card for each built-in personality, and `own` (a button that is already on the page) for the user's. */
export function personalityCards(
  group: HTMLElement,
  grid: HTMLElement,
  own: HTMLButtonElement,
  onPick: (p: Personality) => void
): { show(p: Personality): void; faces(f: Faces): void } {
  const cards = new Map<Personality, HTMLButtonElement>();
  for (const id of BUILT_IN) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'who';
    const face = document.createElement('span');
    face.className = 'face';
    const words = document.createElement('span');
    words.append(span('b', PERSONALITIES[id].name), span('small', PERSONALITIES[id].hint), span('q', helloOf(id).text));
    card.append(face, words);
    cards.set(id, card);
  }
  grid.replaceChildren(...cards.values());
  cards.set('own', own);
  for (const [id, card] of cards) {
    card.setAttribute('role', 'radio');
    card.addEventListener('click', () => onPick(id));
  }

  // The arrows only move: every change starts a new chat with her, Enter or Space makes it.
  group.addEventListener('keydown', (e) => {
    const all = [...cards.values()];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    const to = step(all.map((c) => c.getBoundingClientRect()), at, e.key);
    if (to === null) return;
    e.preventDefault();
    all[to]!.focus();
  });

  return {
    show(p) {
      for (const [id, card] of cards) {
        card.setAttribute('aria-checked', String(id === p));
        card.tabIndex = id === p ? 0 : -1; // Tab reaches the group once
      }
    },
    faces(f) {
      for (const id of BUILT_IN) {
        const picture = f[id];
        if (!picture) continue;
        const img = new Image();
        img.alt = '';
        img.src = URL.createObjectURL(new Blob([picture as Uint8Array<ArrayBuffer>], { type: 'image/png' }));
        cards.get(id)!.querySelector('.face')!.replaceChildren(img);
      }
    }
  };
}
