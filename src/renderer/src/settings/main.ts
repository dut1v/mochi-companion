import type { MemoryCounts, MemoryKind, SettingsField, SettingsForm } from '../../../shared/types';
import { AutoSave } from './auto-save';
import { chips, type ChipsOptions } from './chips';
import { appLabel, exeName } from './form-values';
import { personalityCards } from './personality-cards';

const api = window.nekoSettings;

function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`settings.html is missing #${id}`);
  return e as T;
}
const input = (id: string): HTMLInputElement => el(id);

const SWITCHES = ['eventsEnabled', 'autostart', 'autoFullscreen', 'toolsEnabled'] as const;
const LISTS = ['ignoreApps', 'ignoreTitleWords', 'ignoreFullscreenApps', 'games'] as const;
const LINES = ['userName', 'searchUrl'] as const;

let auto: AutoSave;
let canRestart = false;
/** Puts the value of a field on the page. */
const show = {} as { [F in SettingsField]: (v: SettingsForm[F]) => void };

function showState(): void {
  const s = auto.state;
  for (const e of document.querySelectorAll<HTMLElement>('[data-error]')) {
    const field = e.dataset.error as SettingsField;
    e.textContent = s.errors[field] ?? '';
    document.getElementById(field)?.setAttribute('aria-invalid', String(field in s.errors));
  }
  const status = el('status');
  status.textContent = s.message || (s.status === 'saved' ? 'Saved' : s.status === 'failed' ? 'Not saved, see the marked field' : '');
  status.classList.toggle('bad', s.status === 'failed');
  el('restartBar').hidden = !s.restartNeeded;
}

function setUpFields(): void {
  for (const id of SWITCHES) {
    const box = input(id);
    box.addEventListener('change', () => void auto.set(id, box.checked));
    show[id] = (on) => (box.checked = on);
  }
  for (const id of LINES) {
    const box = input(id);
    box.addEventListener('change', () => void auto.set(id, box.value.trim()));
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') box.blur(); // saves it
    });
    show[id] = (v) => (box.value = v);
  }
  const hours = input('longSessionHours');
  hours.addEventListener('change', () => void auto.set('longSessionHours', hours.valueAsNumber));
  show.longSessionHours = (v) => (hours.value = String(v));

  const talks = [...document.querySelectorAll<HTMLInputElement>('input[name="chattiness"]')];
  for (const r of talks) r.addEventListener('change', () => void auto.set('chattiness', r.value as SettingsForm['chattiness']));
  show.chattiness = (v) => talks.forEach((r) => (r.checked = r.value === v));

  const apps: Omit<ChipsOptions, 'labelledBy' | 'onChange'> = {
    label: appLabel,
    add: 'Add an app',
    placeholder: 'or type its name, like telegram',
    parse: exeName,
    offers: () => api.runningApps()
  };
  const words = { label: (w: string) => w, add: 'Add a word', placeholder: 'A word from the title', parse: (w: string) => w.trim() };
  for (const id of LISTS) {
    const host = document.querySelector<HTMLElement>(`[data-list="${id}"]`)!;
    const list = chips(host, { ...(id === 'ignoreTitleWords' ? words : apps), labelledBy: `${id}Label`, onChange: (v) => void auto.set(id, v) });
    show[id] = (v) => list.show(v);
  }

  show.extraApps = showExtraApps;
  el('addExtraApp').addEventListener('click', () => {
    void api.pickProgram().then((p) => {
      if (!p) return;
      const have = auto.form.extraApps;
      let name = p.name;
      for (let i = 2; name in have; i++) name = `${p.name} ${i}`;
      setExtraApps({ ...have, [name]: p.path });
    });
  });
  show.outfit = () => {}; // picked in the Outfits window

  const who = personalityCards(el('who'), el('whoCards'), el<HTMLButtonElement>('whoOwn'), (p) => {
    who.show(p);
    void auto.set('personality', p).then(() => who.show(auto.form.personality)); // the old one again, if it could not be saved
  });
  show.personality = who.show;
  void api.faces().then(who.faces, () => {}); // the cards say enough without her face
}

function setExtraApps(apps: Record<string, string>): void {
  void auto.set('extraApps', apps).then(() => showExtraApps(auto.form.extraApps));
}

function showExtraApps(apps: Record<string, string>): void {
  el('extraApps').replaceChildren(
    ...Object.entries(apps).map(([name, path]) => {
      const li = document.createElement('li');
      const box = document.createElement('input');
      box.type = 'text';
      box.maxLength = 40;
      box.value = name;
      box.setAttribute('aria-label', `What you call ${name}`);
      box.addEventListener('change', () => {
        const to = box.value.trim();
        if (to === '' || (to !== name && to in auto.form.extraApps)) box.value = name;
        else setExtraApps(Object.fromEntries(Object.entries(auto.form.extraApps).map(([n, p]) => [n === name ? to : n, p])));
      });
      const file = document.createElement('span');
      file.textContent = path;
      file.title = path;
      const cross = document.createElement('button');
      cross.type = 'button';
      cross.className = 'cross';
      cross.textContent = '×';
      cross.setAttribute('aria-label', `Remove ${name}`);
      cross.addEventListener('click', () => {
        setExtraApps(Object.fromEntries(Object.entries(auto.form.extraApps).filter(([n]) => n !== name)));
        el('addExtraApp').focus();
      });
      li.append(box, file, cross);
      return li;
    })
  );
}

const some = (n: number, one: string, many: string): string => (n === 0 ? `No ${many} yet` : n === 1 ? `1 ${one}` : `${n} ${many}`);

function showCounts(m: MemoryCounts): void {
  el('countMessages').textContent = some(m.messages, 'message', 'messages');
  el('countFacts').textContent = some(m.facts, 'fact', 'facts');
  el('countPages').textContent = some(m.pages, 'page', 'pages');
  document.querySelector<HTMLButtonElement>('[data-forget="facts"]')!.disabled = m.facts === 0;
  el('memoryNote').textContent = m.persistent ? 'All of it stays on this PC.' : 'Her memory cannot be saved right now: she forgets everything when she closes.';
}

function showHotkey(hotkey: string | null): void {
  el('hotkey').textContent = hotkey ?? 'none';
}

function setUpTabs(): void {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const select = (tab: HTMLButtonElement): void => {
    for (const t of tabs) {
      t.setAttribute('aria-selected', String(t === tab));
      t.tabIndex = t === tab ? 0 : -1;
      el(t.getAttribute('aria-controls')!).hidden = t !== tab;
    }
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (e) => {
      const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      const next = tabs[(to + tabs.length) % tabs.length]!;
      select(next);
      next.focus();
    });
  });
  select(tabs[0]!);
}

/** Live2D's logo is not in the repository (vendor/cubism/public): without it the words on the page are enough. */
function showLogo(): void {
  const logo = el<HTMLImageElement>('live2dLogo');
  logo.addEventListener('error', () => logo.remove());
  logo.src = './live2d-logo.png';
}

async function init(): Promise<void> {
  setUpTabs();
  showLogo();
  const view = await api.get();
  canRestart = view.canRestart;
  auto = new AutoSave((p) => api.save(p), view.form, showState);
  setUpFields();
  for (const f of Object.keys(show) as SettingsField[]) (show[f] as (v: unknown) => void)(view.form[f]);
  el('talkKey').hidden = !view.voice;
  showHotkey(view.hotkey);
  showCounts(view.memory);
  el('restart').hidden = !canRestart;

  el('restart').addEventListener('click', () => api.restart());
  el('openCharacter').addEventListener('click', () => api.openCharacter());
  el('openSetup').addEventListener('click', () => api.openSetup());
  el('changeHotkey').addEventListener('click', () => {
    void api.changeHotkey().then((ok) => {
      el('hotkeyHint').textContent = ok ? 'Now press the new key. She tells you if it works.' : 'She is hidden now. Bring her back first.';
    });
  });
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-forget]')) {
    b.addEventListener('click', () => void api.clearMemory(b.dataset.forget as MemoryKind).then((m) => m && showCounts(m)));
  }

  // The menu, a new key or her diary may have changed something while this window was behind.
  window.addEventListener('focus', () => {
    void api.get().then((now) => {
      for (const f of auto.rebase(now.form)) (show[f] as (v: unknown) => void)(now.form[f]);
      showHotkey(now.hotkey);
      showCounts(now.memory);
    });
  });
  // Closing the window does not leave the field first: save what is typed there.
  window.addEventListener('pagehide', () => (document.activeElement as HTMLElement | null)?.blur());
}

init().catch(() => {
  el('status').textContent = 'Could not load the settings.';
  el('status').classList.add('bad');
});
