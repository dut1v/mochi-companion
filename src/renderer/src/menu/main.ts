import type { Chattiness, MenuCommand, MenuView } from '../../../shared/types';

const api = window.mochiMenu;

function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`menu.html is missing #${id}`);
  return e as T;
}

const menu = el('menu');
const talks = [...document.querySelectorAll<HTMLInputElement>('input[name="talk"]')];

function show(v: MenuView): void {
  el('line').textContent = v.line;
  el('newPage').hidden = !v.newPage;
  for (const r of talks) r.checked = r.value === v.chattiness;
  el<HTMLInputElement>('silent').checked = v.silentUntil !== null;
  el('until').textContent = v.silentUntil === null ? '' : `until ${v.silentUntil}`;
  const hide = el<HTMLInputElement>('hide');
  hide.checked = v.hidden !== 'no';
  hide.disabled = v.hidden === 'locked';
  el('why').textContent = v.hidden === 'locked' ? 'she comes back when you are done' : '';
  el('muteRow').hidden = v.mute === null;
  el('muteLabel').textContent = v.mute?.label ?? '';
  el<HTMLInputElement>('mute').checked = v.mute?.on ?? false;
}

async function showPicture(v: MenuView): Promise<void> {
  const img = el<HTMLImageElement>('picture');
  img.hidden = v.outfit.picture === null;
  if (!v.outfit.picture) return;
  img.src = URL.createObjectURL(new Blob([v.outfit.picture as Uint8Array<ArrayBuffer>], { type: 'image/png' }));
  await img.decode().catch(() => (img.hidden = true));
}

/** The window is as high as the menu in it. */
function fit(): void {
  menu.hidden = false;
  const pad = getComputedStyle(document.body);
  api.ready(menu.getBoundingClientRect().height + parseFloat(pad.paddingTop) + parseFloat(pad.paddingBottom));
}

function run(command: MenuCommand): void {
  void api
    .run(command)
    .then((v) => {
      if (!v) return;
      show(v);
      fit();
    })
    .catch(() => {}); // it closed meanwhile
}

for (const r of talks) r.addEventListener('change', () => run({ do: 'talk', how: r.value as Chattiness }));
for (const id of ['silent', 'hide', 'mute'] as const) {
  const box = el<HTMLInputElement>(id);
  box.addEventListener('change', () => run({ do: id, on: box.checked }));
}
for (const what of ['outfits', 'diary', 'settings'] as const) el(what).addEventListener('click', () => run({ do: 'open', what }));
el('quit').addEventListener('click', () => run({ do: 'quit' }));

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') api.close();
});
// The clear edge around the menu belongs to its window, but not to the menu.
document.addEventListener('pointerdown', (e) => {
  if (!(e.target as Element).closest('#menu')) api.close();
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

const view = await api.get();
show(view);
await showPicture(view);
fit();
menu.focus(); // Tab goes to the first tile
