import { Book, dayTitle, type DiaryPage } from './book';

const api = window.nekoDiary;
const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const holder = byId('book');
const status = byId('status');
const where = byId('where');
const back = byId<HTMLButtonElement>('back');
const forward = byId<HTMLButtonElement>('forward');
const tear = byId<HTMLButtonElement>('tear');
let book: Book;

const TURN_MS = 420; // as long as the animation in diary.html
const SVG = 'http://www.w3.org/2000/svg';

function paw(): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('aria-hidden', 'true');
  for (const [cx, cy, rx, ry, turn] of [[32, 43, 15, 12, 0], [12, 29, 6, 8, -25], [24, 15, 6.5, 9, -8], [40, 15, 6.5, 9, 8], [52, 29, 6, 8, 25]]) {
    const e = document.createElementNS(SVG, 'ellipse');
    for (const [k, v] of Object.entries({ cx, cy, rx, ry, transform: `rotate(${turn} ${cx} ${cy})` })) e.setAttribute(k, String(v));
    svg.append(e);
  }
  return svg;
}

function element(tag: string, className: string, text: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text; // her words are only ever text
  return e;
}

function pageSheet(p: DiaryPage): HTMLElement {
  const sheet = document.createElement('article');
  sheet.className = 'sheet page';
  const print = paw();
  print.classList.add('paw');
  print.style.transform = `rotate(${(Number(p.day.slice(-2)) * 37) % 70 - 35}deg)`; // each day its own, always the same
  const body = element('p', 'text', p.text);
  body.tabIndex = 0; // a long page can be scrolled with the keyboard
  sheet.append(print, element('h1', 'day', dayTitle(p.day, new Date().getFullYear())), body);
  return sheet;
}

function coverSheet(): HTMLElement {
  const sheet = document.createElement('section');
  sheet.className = 'sheet cover';
  sheet.append(element('h1', '', "Mochi's Diary"), paw(), element('p', 'note', 'KEEP OUT!! Yes, you.'));
  return sheet;
}

/** `turned`: +1 the old page goes over to the left, -1 the new one comes back from there. */
function show(turned = 0): void {
  for (const old of holder.querySelectorAll('.turning')) old.remove();
  const before = holder.lastElementChild;
  const sheet = book.page ? pageSheet(book.page) : coverSheet();
  const moving = turned > 0 ? before : turned < 0 ? sheet : null;
  if (turned > 0) holder.prepend(sheet);
  else holder.append(sheet);
  if (!moving || !before) before?.remove();
  else {
    moving.classList.add('turning');
    moving.classList.toggle('back', turned < 0);
    setTimeout(() => {
      moving.classList.remove('turning', 'back');
      before.remove();
    }, TURN_MS);
  }
  where.textContent = book.number === 0 ? 'Cover' : `${book.number} of ${book.count}`;
  back.disabled = !book.canBack;
  forward.disabled = !book.canForward;
  tear.hidden = book.page === null;
  status.textContent = hint();
}

function hint(): string {
  if (book.canForward) return '';
  if (book.waiting) return `She has not written about ${dayTitle(book.waiting, new Date().getFullYear())} yet.`;
  return book.count === 0 ? 'Nothing here yet. She writes about a day once it is over.' : '';
}

function turn(step: number): void {
  if (book.turn(step)) show(Math.sign(step));
}

back.addEventListener('click', () => turn(-1));
forward.addEventListener('click', () => turn(1));
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || !book) return;
  const step = { ArrowLeft: -1, PageUp: -1, ArrowRight: 1, PageDown: 1, Home: -Infinity, End: Infinity }[e.key];
  if (step === undefined) return;
  e.preventDefault();
  turn(step);
});
tear.addEventListener('click', () => {
  const day = book.page?.day;
  if (!day) return;
  tear.disabled = true;
  api
    .tear(day)
    .then((view) => {
      if (!view) return;
      book.update(view);
      show();
    })
    .catch(() => (status.textContent = 'The page would not come out.'))
    .finally(() => (tear.disabled = false));
});

async function init(): Promise<void> {
  const view = await api.get();
  book = new Book(view);
  show();
  if (!view.persistent) status.textContent = 'Her diary cannot be saved on this PC right now.';
  api.onChanged(() => {
    void api.get().then((v) => {
      book.update(v);
      show();
    });
  });
}

init().catch(() => (status.textContent = 'The diary would not open.'));
