import type { SettingsField, SettingsForm } from '../../../shared/types';
import { addLine, diffForm, extraAppsToLines, linesToList, listToLines, parseExtraApps } from './form-text';

const api = window.nekoSettings;

function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`settings.html is missing #${id}`);
  return e as T;
}

const text = (id: string): HTMLInputElement | HTMLTextAreaElement => el(id);
const check = (id: string): HTMLInputElement => el(id);
const listBoxes = ['ignoreApps', 'ignoreTitleWords', 'games', 'ignoreFullscreenApps'] as const;
const pickable = ['ignoreApps', 'games', 'ignoreFullscreenApps'] as const;

let baseline: SettingsForm;
let canRestart = false;
let restartPending = false;
let vrmPath = '';

function setStatus(message: string, isError = false): void {
  const s = el('statusText');
  s.textContent = message;
  s.style.color = isError ? '#c0392b' : '';
}

function setFieldError(field: SettingsField, message: string): void {
  for (const e of document.querySelectorAll<HTMLElement>(`[data-error="${field}"]`)) e.textContent = message;
}

function clearErrors(): void {
  for (const e of document.querySelectorAll<HTMLElement>('[data-error]')) e.textContent = '';
}

function showForm(f: SettingsForm): void {
  text('userName').value = f.userName;
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="body"]')) r.checked = r.value === f.body;
  vrmPath = f.vrmPath;
  el('vrmPath').textContent = vrmPath;
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="chattiness"]')) r.checked = r.value === f.chattiness;
  check('eventsEnabled').checked = f.eventsEnabled;
  for (const id of listBoxes) text(id).value = listToLines(f[id]);
  check('autoFullscreen').checked = f.autoFullscreen;
  check('toolsEnabled').checked = f.toolsEnabled;
  text('searchUrl').value = f.searchUrl;
  text('extraApps').value = extraAppsToLines(f.extraApps);
  text('longSessionHours').value = String(f.longSessionHours);
  check('autostart').checked = f.autostart;
}

function readForm(): { form: SettingsForm; badLines: number[] } {
  const chosen = document.querySelector<HTMLInputElement>('input[name="chattiness"]:checked');
  const look = document.querySelector<HTMLInputElement>('input[name="body"]:checked');
  const extra = parseExtraApps(text('extraApps').value);
  const form: SettingsForm = {
    userName: text('userName').value.trim(),
    body: (look?.value ?? baseline.body) as SettingsForm['body'],
    vrmPath,
    chattiness: (chosen?.value ?? baseline.chattiness) as SettingsForm['chattiness'],
    eventsEnabled: check('eventsEnabled').checked,
    ignoreApps: linesToList(text('ignoreApps').value),
    ignoreTitleWords: linesToList(text('ignoreTitleWords').value),
    longSessionHours: Number(text('longSessionHours').value),
    games: linesToList(text('games').value),
    ignoreFullscreenApps: linesToList(text('ignoreFullscreenApps').value),
    autoFullscreen: check('autoFullscreen').checked,
    toolsEnabled: check('toolsEnabled').checked,
    searchUrl: text('searchUrl').value.trim(),
    // A field with unparsable lines is not sent: keep the saved value so diffForm sees no change.
    extraApps: extra.badLines.length > 0 ? baseline.extraApps : extra.apps,
    autostart: check('autostart').checked
  };
  return { form, badLines: extra.badLines };
}

function showCounts(m: { messages: number; facts: number; persistent: boolean }): void {
  const base = `${m.messages} messages and ${m.facts} facts saved.`;
  (el('forgetFacts') as HTMLButtonElement).disabled = m.facts === 0;
  el('memoryCounts').textContent = m.persistent ? base : `${base} (memory is not saved to disk)`;
}

async function refreshPicker(select: HTMLSelectElement): Promise<void> {
  const box = text(select.dataset.pick as string);
  let names: string[] = [];
  try {
    names = await api.runningApps();
  } catch {
    names = [];
  }
  const have = new Set(linesToList(box.value).map((l) => l.toLowerCase()));
  const free = names.filter((n) => !have.has(n.toLowerCase()));
  select.replaceChildren();
  const first = document.createElement('option');
  first.value = '';
  first.textContent = 'Add a running app…';
  select.append(first);
  if (free.length === 0) {
    const none = document.createElement('option');
    none.disabled = true;
    none.textContent = '(no apps with windows)';
    select.append(none);
  }
  for (const n of free) {
    const o = document.createElement('option');
    o.value = n;
    o.textContent = n;
    select.append(o);
  }
  select.selectedIndex = 0;
}

async function save(): Promise<void> {
  clearErrors();
  el('warning').textContent = '';
  el('restart').hidden = !restartPending;
  const { form, badLines } = readForm();
  if (badLines.length > 0) {
    setFieldError('extraApps', `Line ${badLines[0]}: use Name = C:\\full\\path\\app.exe`);
  }
  let result;
  try {
    result = await api.save(diffForm(baseline, form));
  } catch {
    setStatus('Could not save.', true);
    return;
  }
  if (result.ok) {
    baseline = form;
    if (result.restartNeeded && canRestart) restartPending = true;
    el('restart').hidden = !restartPending;
    if (badLines.length > 0) {
      const where = badLines.length === 1 ? `line ${badLines[0]}` : `lines ${badLines.join(', ')}`;
      setStatus(`Saved, except Extra apps: fix ${where} and save again.`, true);
    } else if (result.restartNeeded) {
      setStatus(canRestart ? 'Saved. Some changes apply after restart.' : 'Saved. Restart Mochi to apply the rest.');
    } else if (restartPending) {
      setStatus('Saved. Some changes still apply after restart.');
    } else {
      setStatus('Saved.');
    }
    el('warning').textContent = result.warning ?? '';
    return;
  }
  for (const [field, message] of Object.entries(result.errors)) {
    if (message) setFieldError(field as SettingsField, message);
  }
  setStatus(result.message ?? (badLines.length > 0 ? 'Fix the marked fields.' : 'Could not save.'), true);
}

async function clear(kind: 'conversation' | 'facts'): Promise<void> {
  const counts = await api.clearMemory(kind);
  if (counts) showCounts(counts);
}

async function init(): Promise<void> {
  const view = await api.get();
  baseline = view.form;
  canRestart = view.canRestart;
  showForm(view.form);
  document.querySelector<HTMLInputElement>('input[name="body"][value="live2d"]')!.disabled = !view.live2dAvailable;
  el('live2dMissing').hidden = view.live2dAvailable;
  el('hotkey').textContent = view.hotkey ?? '(not set)';
  showCounts(view.memory);

  el('save').addEventListener('click', () => void save());
  el('restart').addEventListener('click', () => api.restart());
  el('openCharacter').addEventListener('click', () => api.openCharacter());
  el('browse').addEventListener('click', () => {
    void api.pickVrm().then((p) => {
      if (p) {
        vrmPath = p;
        el('vrmPath').textContent = p;
      }
    });
  });
  el('changeHotkey').addEventListener('click', () => {
    api.changeHotkey();
    el('hotkeyHint').hidden = false;
  });
  el('forgetConversations').addEventListener('click', () => void clear('conversation'));
  el('forgetFacts').addEventListener('click', () => void clear('facts'));

  for (const id of pickable) {
    const select = document.querySelector<HTMLSelectElement>(`select[data-pick="${id}"]`);
    if (!select) continue;
    select.addEventListener('focus', () => void refreshPicker(select));
    select.addEventListener('change', () => {
      if (select.value !== '') {
        const box = text(id);
        box.value = addLine(box.value, select.value);
      }
      select.selectedIndex = 0;
    });
    await refreshPicker(select);
  }
}

init().catch(() => setStatus('Could not load settings.', true));
