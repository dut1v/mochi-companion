import type { Outfit } from '../../../shared/outfits';

const api = window.nekoOutfits;
const list = document.getElementById('outfits')!;
const status = document.getElementById('status')!;
const cards = new Map<Outfit, HTMLButtonElement>();
let wearing: Outfit;

function say(text: string, isError = false): void {
  status.textContent = text;
  status.classList.toggle('error', isError);
}

function mark(id: Outfit): void {
  wearing = id;
  const current = cards.get(id) ?? cards.values().next().value;
  for (const [other, card] of cards) {
    card.setAttribute('aria-checked', String(other === id));
    card.tabIndex = card === current ? 0 : -1; // Tab reaches the group once, arrows move inside it
  }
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
  if (wearing !== id) return; // another one was picked meanwhile
  if (problem === null) return say('Pick one, and she changes at once.');
  mark(before);
  say(problem, true);
}

function makeCard(id: Outfit, name: string, picture: Uint8Array | null): HTMLButtonElement {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'outfit';
  card.setAttribute('role', 'radio');
  const image = picture ? new Image() : document.createElement('span');
  if (image instanceof HTMLImageElement && picture) {
    image.alt = '';
    image.src = URL.createObjectURL(new Blob([picture as Uint8Array<ArrayBuffer>], { type: 'image/png' }));
  } else image.className = 'none';
  const label = document.createElement('span');
  label.className = 'name';
  label.textContent = name;
  card.append(image, label);
  card.addEventListener('click', () => void wear(id));
  return card;
}

list.addEventListener('keydown', (e) => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (step === undefined) return;
  const all = [...cards.values()];
  const at = all.indexOf(document.activeElement as HTMLButtonElement);
  if (at < 0) return;
  e.preventDefault();
  all[(at + step + all.length) % all.length]!.focus(); // Enter or Space puts it on
});

async function init(): Promise<void> {
  const view = await api.get();
  for (const o of view.outfits) {
    const card = makeCard(o.id, o.name, o.picture);
    cards.set(o.id, card);
    list.append(card);
  }
  mark(view.wearing);
  if (view.outfits.length === 0) say('This copy has no outfits.', true);
}

init().catch(() => say('Could not load her outfits.', true));
