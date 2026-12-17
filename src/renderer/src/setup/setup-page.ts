// The first-setup page: copies the view model into the DOM and turns clicks into window.mochiSetup calls.
import type { SetupPageState } from '../../../shared/setup-types';
import { pickLang, TEXTS } from './setup-texts';
import { viewModel } from './setup-view-model';

const api = window.mochiSetup;
const lang = pickLang(navigator.language);
const T = TEXTS[lang];

function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`setup.html is missing #${id}`);
  return e as T;
}

function setText(id: string, text: string): void {
  el(id).textContent = text;
}

document.documentElement.lang = lang;
document.title = T.title;
setText('title', T.title);
setText('yourPc', T.yourPc);
setText('toDownload', T.toDownload);
setText('voiceLabel', T.voiceToggle);
setText('modelLabel', T.modelLabel);
setText('modelBig', T.modelBig);
setText('modelSmall', T.modelSmall);
setText('later', T.later);
setText('stop', T.stop);
setText('restart', T.restart);
setText('total', T.checking);

const voiceBox = el<HTMLInputElement>('voice');
const modelRadios = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="model"]'));

function render(state: SetupPageState): void {
  const v = state.view;
  const vm = viewModel(v, lang, state.canRestart);

  const hw = el('hardware');
  hw.replaceChildren(
    ...vm.hardware.map((line) => {
      const li = document.createElement('li');
      li.textContent = line.text;
      if (!line.ok) li.className = 'warn';
      return li;
    })
  );

  voiceBox.checked = v.choice.voice;
  voiceBox.disabled = !vm.choiceEnabled;
  for (const r of modelRadios) {
    r.checked = r.value === v.choice.chatModel;
    r.disabled = !vm.choiceEnabled;
  }

  const parts = el('parts');
  parts.replaceChildren(
    ...vm.rows.map((row) => {
      const box = document.createElement('div');
      box.className = `part ${row.status}`;
      const head = document.createElement('div');
      head.className = 'head';
      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = row.label;
      const size = document.createElement('span');
      size.className = 'size';
      size.textContent = row.sizeText;
      head.append(label, size);
      box.append(head);
      if (row.statusText || row.progressText) {
        const status = document.createElement('div');
        status.className = 'status';
        status.textContent = [row.statusText, row.progressText].filter(Boolean).join(' · ');
        box.append(status);
      }
      if (row.status === 'running') {
        const bar = document.createElement('div');
        bar.className = row.progress === null ? 'bar busy' : 'bar';
        const fill = document.createElement('div');
        if (row.progress !== null) fill.style.width = `${Math.round(row.progress * 100)}%`;
        bar.append(fill);
        box.append(bar);
      }
      if (row.error) {
        const err = document.createElement('div');
        err.className = 'error';
        err.textContent = row.error;
        box.append(err);
      }
      if (row.ollamaLink) {
        const link = document.createElement('button');
        link.type = 'button';
        link.className = 'link';
        link.textContent = T.ollamaSite;
        link.addEventListener('click', () => api.openOllamaSite());
        box.append(link);
      }
      return box;
    })
  );

  setText('total', vm.totalText);
  el('warnings').replaceChildren(
    ...vm.warnings.map((w) => {
      const li = document.createElement('li');
      li.textContent = w;
      return li;
    })
  );
  const blocked = el('blocked');
  blocked.hidden = vm.blockedText === null;
  blocked.textContent = vm.blockedText ?? '';
  const done = el('done');
  done.hidden = vm.doneText === null;
  done.textContent = vm.doneText ?? '';

  const start = el<HTMLButtonElement>('start');
  start.textContent = vm.startText;
  start.disabled = !vm.startEnabled;
  start.hidden = v.finished;
  el('stop').hidden = !vm.cancelVisible;
  el('restart').hidden = !vm.restartVisible;
}

const choose = (): void => {
  const chatModel = modelRadios.find((r) => r.checked)?.value === 'small' ? 'small' : 'big';
  void api.setChoice({ chatModel, voice: voiceBox.checked }).then(render);
};
voiceBox.addEventListener('change', choose);
for (const r of modelRadios) r.addEventListener('change', choose);
el('start').addEventListener('click', () => api.start());
el('stop').addEventListener('click', () => api.cancel());
el('restart').addEventListener('click', () => api.restart());
el('later').addEventListener('click', () => window.close());

api.onChange(render);
void api.view().then((s) => {
  render(s);
  return api.check().then(render);
});
