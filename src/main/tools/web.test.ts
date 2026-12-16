import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SEARCH_URL, openUrlTool, safeUrl, webSearchTool } from './web';

const ctx = { signal: new AbortController().signal, now: () => 0 };

describe('safeUrl', () => {
  it('allows only http and https', () => {
    expect(safeUrl('https://example.com')).toBe('https://example.com/');
    expect(safeUrl('http://example.com/a?b=1')).toBe('http://example.com/a?b=1');
    expect(safeUrl('example.com/x')).toBe('https://example.com/x');
    expect(safeUrl('example.com:8080/x')).toBe('https://example.com:8080/x');
    for (const bad of [
      'javascript:alert(1)',
      'file:///C:/x',
      'ms-settings:privacy',
      '\\\\server\\share',
      'https://user:pw@example.com',
      'https://user@example.com',
      'https://exa mple.com',
      'localhost',
      '',
      '   ',
    ])
      expect(safeUrl(bad), bad).toBeNull();
  });
});

describe('open_url', () => {
  it('opens a safe url and refuses the rest', async () => {
    const open = vi.fn().mockResolvedValue(undefined);
    const tool = openUrlTool(open);
    expect(await tool.run({ url: 'example.com/x' }, ctx)).toMatchObject({ ok: true, followUp: false });
    expect(open).toHaveBeenCalledWith('https://example.com/x');
    open.mockClear();
    const bad = await tool.run({ url: 'javascript:alert(1)' }, ctx);
    expect(bad).toMatchObject({ ok: false, followUp: true });
    expect(open).not.toHaveBeenCalled();
  });
});

describe('web_search', () => {
  it('encodes the query', async () => {
    const open = vi.fn().mockResolvedValue(undefined);
    const r = await webSearchTool(open, DEFAULT_SEARCH_URL).run({ query: 'кот & собака #1' }, ctx);
    expect(r).toMatchObject({ ok: true, followUp: false });
    expect(open).toHaveBeenCalledWith(
      'https://www.google.com/search?q=%D0%BA%D0%BE%D1%82%20%26%20%D1%81%D0%BE%D0%B1%D0%B0%D0%BA%D0%B0%20%231',
    );
  });
  it('falls back to the default search url when the configured one is unsafe', async () => {
    const open = vi.fn().mockResolvedValue(undefined);
    await webSearchTool(open, 'javascript:alert(1)//').run({ query: 'cats' }, ctx);
    expect(open).toHaveBeenCalledWith(DEFAULT_SEARCH_URL + 'cats');
  });
  it('uses a configured safe search url', async () => {
    const open = vi.fn().mockResolvedValue(undefined);
    await webSearchTool(open, 'https://duckduckgo.com/?q=').run({ query: 'a b' }, ctx);
    expect(open).toHaveBeenCalledWith('https://duckduckgo.com/?q=a%20b');
  });
});
