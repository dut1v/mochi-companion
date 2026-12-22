import { describe, expect, it } from 'vitest';
import { keepOnPage } from './navigation';

const PAGE = 'file:///C:/Mochi/out/renderer/index.html';

/** Whether the overlay lets its page go to `url`. */
function lets(url: string): boolean {
  let listener: (e: { preventDefault(): void; url: string }) => void = () => {};
  keepOnPage({ getURL: () => PAGE, on: (_event, l) => (listener = l), setWindowOpenHandler: () => {} });
  let allowed = true;
  listener({ url, preventDefault: () => (allowed = false) });
  return allowed;
}

describe('the overlay stays on its page', () => {
  it('a dropped file or link does not replace her', () => {
    expect(lets('https://example.com/')).toBe(false);
    expect(lets('file:///C:/Users/me/picture.png')).toBe(false);
  });

  it('she may start over: the graphics driver restarted', () => {
    expect(lets(PAGE)).toBe(true);
  });

  it('opens no windows', () => {
    let action = '';
    keepOnPage({ getURL: () => PAGE, on: () => {}, setWindowOpenHandler: (h) => (action = h().action) });
    expect(action).toBe('deny');
  });
});
