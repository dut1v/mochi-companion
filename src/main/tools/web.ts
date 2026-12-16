// No electron and no node modules here: `open` is injected, and shared/settings.ts imports safeUrl.
import type { ToolDef } from './registry';

export const DEFAULT_SEARCH_URL = 'https://www.google.com/search?q=';

const BARE_DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#].*)?$/i;

/** Only http(s) without credentials; a bare domain like `example.com/x` gets https://. Anything else is null. */
export function safeUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s || /[\u0000- \u007f]/.test(s)) return null;
  try {
    const u = new URL(BARE_DOMAIN.test(s) ? `https://${s}` : s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    return u.href;
  } catch {
    return null;
  }
}

export function openUrlTool(open: (url: string) => Promise<void>): ToolDef {
  return {
    name: 'open_url',
    description: 'Open a website or online service in the browser, e.g. YouTube is https://www.youtube.com. Only http and https.',
    params: {
      properties: { url: { type: 'string', maxLength: 2000, description: 'Full address, e.g. https://www.youtube.com' } },
      required: ['url'],
    },
    async run(args) {
      const url = safeUrl(String(args.url));
      if (!url) return { ok: false, text: 'Only http and https links.', followUp: true };
      await open(url);
      return { ok: true, text: `Opened ${url}.`, followUp: false };
    },
  };
}

export function webSearchTool(open: (url: string) => Promise<void>, searchUrl: string): ToolDef {
  const base = safeUrl(searchUrl) ?? DEFAULT_SEARCH_URL;
  return {
    name: 'web_search',
    description: 'Search the web for something to read or look up (Russian: найди, поищи). Opens the results in the browser.',
    params: {
      properties: { query: { type: 'string', minLength: 1, maxLength: 300, description: 'What to search for, in any language' } },
      required: ['query'],
    },
    async run(args) {
      await open(base + encodeURIComponent(String(args.query)));
      return { ok: true, text: `Searched for ${String(args.query)}.`, followUp: false };
    },
  };
}
