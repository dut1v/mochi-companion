import { describe, expect, it } from 'vitest';
import { pickLang, TEXTS } from './setup-texts';

describe('setup texts', () => {
  it('Russian and English have the same keys and no empty strings', () => {
    expect(Object.keys(TEXTS.ru).sort()).toEqual(Object.keys(TEXTS.en).sort());
    for (const lang of ['ru', 'en'] as const) {
      for (const [key, value] of Object.entries(TEXTS[lang])) expect(value.trim(), `${lang}.${key}`).not.toBe('');
    }
  });
  it('picks Russian for ru*, English otherwise', () => {
    expect(pickLang('ru-RU')).toBe('ru');
    expect(pickLang('ru')).toBe('ru');
    expect(pickLang('en-US')).toBe('en');
    expect(pickLang('de')).toBe('en');
    expect(pickLang('')).toBe('en');
  });
});
