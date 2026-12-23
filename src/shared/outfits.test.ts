import { describe, expect, it } from 'vitest';
import { CUTS, GROUPS, isAsDrawn, isOutfit, OUTFITS, WARDROBE } from './outfits';

describe('her wardrobe', () => {
  it('has the six drawn models and nine more looks', () => {
    expect(OUTFITS.filter(isAsDrawn)).toEqual(CUTS);
    expect(OUTFITS).toHaveLength(15);
    expect(CUTS).toEqual(['vest', 'dress', 'sailor', 'hoodie', 'pinafore', 'winter']);
    expect(OUTFITS.filter((o) => WARDROBE[o].cut === 'vest')).toEqual(['vest', 'vest-black', 'vest-school', 'vest-autumn']);
  });

  it('every outfit has a name of its own, and an id that can be a file name', () => {
    const names = OUTFITS.map((o) => WARDROBE[o].name);
    expect(new Set(names).size).toBe(names.length);
    for (const o of OUTFITS) expect(o).toMatch(/^[a-z][a-z-]*$/);
  });

  it('knows an outfit from anything else', () => {
    expect(['vest', 'dress', 'dress-night'].every(isOutfit)).toBe(true);
    for (const v of ['Dress', 'kimono', 'toString', '__proto__', '', undefined, 1, ['dress']]) expect(isOutfit(v)).toBe(false);
  });
});

describe('GROUPS', () => {
  it('has every cut exactly once, so no outfit is missing from the window or shown twice', () => {
    expect(GROUPS.flatMap((g) => [...g.cuts]).sort()).toEqual([...CUTS].sort());
  });
});
