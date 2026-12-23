/** The part of Electron's WebContents the guard needs. */
export interface GuardedPage {
  getURL(): string;
  on(event: 'will-navigate', listener: (e: { preventDefault(): void; url: string }) => void): unknown;
  setWindowOpenHandler(handler: () => { action: 'deny' }): void;
}

/**
 * The overlay must never navigate: a dropped file or link would replace the page and drop the preload bridge.
 * Loading the same page again is fine: she starts over that way when the graphics driver restarts, and changes her outfit.
 */
export function keepOnPage(page: GuardedPage): void {
  page.on('will-navigate', (e) => {
    if (e.url !== page.getURL()) e.preventDefault();
  });
  page.setWindowOpenHandler(() => ({ action: 'deny' }));
}
