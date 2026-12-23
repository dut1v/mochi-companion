import { withItem } from './form-values';

export interface ChipsOptions {
  /** The id of the heading above the list. */
  labelledBy: string;
  label(item: string): string;
  /** 'Add an app': the button that opens the field. */
  add: string;
  placeholder: string;
  /** What was typed as an item; '' adds nothing. */
  parse(typed: string): string;
  /** Items to pick from, asked for each time the field opens. */
  offers?(): Promise<string[]>;
  onChange(list: string[]): void;
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
};
const button = (className: string, text: string, onClick: () => void): HTMLButtonElement => {
  const b = make('button', className, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
};

/** A list of short things: each can be taken out by its cross, new ones are picked or typed. */
export function chips(host: HTMLElement, o: ChipsOptions): { show(list: string[]): void } {
  let list: string[] = [];
  const row = make('ul', 'chips');
  row.setAttribute('aria-labelledby', o.labelledBy);
  const box = make('div', 'adding');
  box.hidden = true;
  const add = button('add', o.add, () => (box.hidden ? void open() : close()));
  add.setAttribute('aria-expanded', 'false');
  const last = make('li');
  last.append(add);
  host.append(row, box);

  const change = (next: string[]): void => {
    if (next === list) return;
    list = next;
    draw();
    o.onChange([...list]);
  };

  function draw(): void {
    const items = list.map((item) => {
      const li = make('li', 'chip');
      const text = make('span', '', o.label(item));
      text.title = item;
      const cross = button('cross', '×', () => {
        change(list.filter((x) => x !== item));
        add.focus();
      });
      cross.setAttribute('aria-label', `Remove ${o.label(item)}`);
      li.append(text, cross);
      return li;
    });
    row.replaceChildren(...items, last);
  }

  function close(): void {
    box.hidden = true;
    add.setAttribute('aria-expanded', 'false');
    add.focus();
  }

  async function open(): Promise<void> {
    const form = make('form');
    const field = make('input');
    field.type = 'text';
    field.spellcheck = false;
    field.placeholder = o.placeholder;
    field.setAttribute('aria-label', o.placeholder);
    const ok = make('button', 'btn', 'Add');
    form.append(field, ok);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      change(withItem(list, o.parse(field.value)));
      close();
    });
    box.replaceChildren(form);
    box.hidden = false;
    add.setAttribute('aria-expanded', 'true');
    field.focus();
    if (!o.offers) return;
    const names = await o.offers().catch(() => []);
    const free = names.filter((n) => withItem(list, n) !== list);
    if (free.length === 0 || !form.isConnected) return;
    const running = make('div', 'running');
    running.append(
      ...free.map((n) => {
        const b = button('', o.label(n), () => {
          change(withItem(list, n));
          close();
        });
        b.title = n;
        return b;
      })
    );
    form.before(make('p', '', 'Running now:'), running);
  }

  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });

  return {
    show(next) {
      list = [...next];
      draw();
    }
  };
}
