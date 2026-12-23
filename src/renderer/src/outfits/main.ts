import { GROUPS, WARDROBE, type Outfit } from '../../../shared/outfits';
import type { OutfitsView } from '../../../shared/types';
import { step } from './grid';

const api = window.nekoOutfits;
const list = document.getElementById('outfits')!;
const status = document.getElementById('status')!;
const worn = document.getElementById('worn') as HTMLImageElement;
/** In the order they are shown. */
const cards = new Map<Outfit, { button: HTMLButtonElement; url: string | null }>();
let wearing: Outfit;

function say(text: string, isError = false): void {
  status.textContent = text;
  status.classList.toggle('error', isError);
}

function mark(id: Outfit): void {
  wearing = id;
  const here = cards.get(id);
  const stop = here ?? cards.values().next().value;
  for (const [other, card] of cards) {
    card.button.setAttribute('aria-checked', String(other === id));
    card.button.tabIndex = card === stop ? 0 : -1; // Tab reaches the group once, arrows move inside it
  }
  document.getElementById('name')!.textContent = WARDROBE[id].name;
  worn.hidden = !here?.url;
  if (here?.url) worn.src = here.url;
  if (here) say('She is wearing it now');
  else say(cards.size === 0 ? 'This copy has no outfits.' : 'This copy does not have it. Pick another one.', true);
}

async function wear(id: Outfit): Promise<void> {
  if (id === wearing) return;
  const before = wearing;
  mark(id);
  let problem: string | null;
  try {
    problem = await api.wear(id);
  } catch {
    problem = 'She could not change.';
  }
  if (problem === null || wearing !== id) return; // another one was picked meanwhile
  mark(before);
  say(problem, true);
}

function makeCard({ id, name, picture }: OutfitsView['outfits'][number]): HTMLButtonElement {
  const url = picture && URL.createObjectURL(new Blob([picture as Uint8Array<ArrayBuffer>], { type: 'image/png' }));
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'outfit';
  button.setAttribute('role', 'radio');
  const frame = document.createElement('span');
  frame.className = 'picture';
  if (url) {
    const img = new Image();
    img.alt = '';
    img.src = url;
    frame.append(img);
  }
  const label = document.createElement('span');
  label.textContent = name;
  button.append(frame, label);
  button.addEventListener('click', () => void wear(id));
  cards.set(id, { button, url });
  return button;
}

list.addEventListener('keydown', (e) => {
  const all = [...cards.values()].map((c) => c.button);
  const at = all.indexOf(document.activeElement as HTMLButtonElement);
  if (at < 0) return;
  const to = step(all.map((b) => b.getBoundingClientRect()), at, e.key);
  if (to === null) return;
  e.preventDefault();
  all[to]!.focus(); // Enter or Space puts it on
});

async function init(): Promise<void> {
  const view = await api.get();
  for (const g of GROUPS) {
    const mine = view.outfits.filter((o) => g.cuts.includes(WARDROBE[o.id].cut));
    if (mine.length === 0) continue;
    const title = document.createElement('h2');
    title.textContent = g.name;
    const group = document.createElement('div');
    group.className = 'group';
    group.append(...mine.map(makeCard));
    list.append(title, group);
  }
  mark(view.wearing);
}

init().catch(() => say('Could not load her outfits.', true));
