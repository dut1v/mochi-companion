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
setText('yourPc', T.yourPc);
setText('toDownload', T.toDownload);
setText('voiceLabel', T.voiceToggle);
setText('modelLabel', T.modelLabel);
setText('modelHint', T.modelHint);
setText('closeNote', T.closeNote);
setText('modelBig', T.modelBig);
setText('modelSmall', T.modelSmall);
setText('stop', T.stop);
setText('restart', T.restart);
setText('total', T.checking);

const voiceBox = el<HTMLInputElement>('voice');
const modelRadios = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="model"]'));

function render(state: SetupPageState): void {
  const v = state.view;
  const vm = viewModel(v, lang, state.canRestart);

  document.body.dataset.mode = vm.mode; // setup.html hides what does not belong to it
  document.title = vm.title;
  setText('title', vm.title);
  const overall = el('overall');
  overall.hidden = vm.overall === null;
  if (vm.overall) {
    const percent = Math.round(vm.overall.progress * 100);
    el('fill').style.width = `${percent}%`;
    const bar = el('bar');
    bar.classList.toggle('busy', vm.overall.busy);
    bar.setAttribute('aria-valuenow', String(percent));
    setText('overallText', vm.overall.text);
  }

  el('hardware').replaceChildren(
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

  el('parts').replaceChildren(
    ...vm.rows.map((row) => {
      const li = document.createElement('li');
      li.className = row.status;
      const line = (className: string, text: string): HTMLElement => {
        const e = document.createElement('span');
        e.className = className;
        e.textContent = text;
        li.append(e);
        return e;
      };
      line('label', row.label).title = row.hint;
      line('side', row.side);
      if (row.note) line('note', row.note);
      if (row.error) line('error', row.error);
      if (row.ollamaLink) {
        const link = document.createElement('button');
        link.type = 'button';
        link.className = 'link';
        link.textContent = T.ollamaSite;
        link.addEventListener('click', () => api.openOllamaSite());
        li.append(link);
      }
      return li;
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
  start.hidden = v.finished || v.running;
  setText('later', vm.laterText);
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
