/** Her wardrobe. The names are what the Outfits window shows. */

/** A cut is a drawn model of its own (CUT_DIRS in main/overlay/live2d-files.ts). */
export const CUTS = ['vest', 'dress', 'sailor', 'hoodie', 'pinafore', 'winter'] as const;
export type Cut = (typeof CUTS)[number];

/** An outfit called like its cut is the model as it was drawn; any other is that model in colours of its own (lookFile). */
export const WARDROBE = {
  vest: { cut: 'vest', name: 'Knit vest' },
  'vest-black': { cut: 'vest', name: 'Black and red check' },
  'vest-school': { cut: 'vest', name: 'School blue' },
  'vest-autumn': { cut: 'vest', name: 'Autumn' },
  dress: { cut: 'dress', name: 'Lavender dress' },
  'dress-red-check': { cut: 'dress', name: 'Red check dress' },
  'dress-mint': { cut: 'dress', name: 'Mint with daisies' },
  'dress-night': { cut: 'dress', name: 'Starry night' },
  'dress-sakura': { cut: 'dress', name: 'Sakura' },
  'dress-black': { cut: 'dress', name: 'Black with a red bow' },
  'dress-new-year': { cut: 'dress', name: 'New Year' },
  sailor: { cut: 'sailor', name: 'Sailor uniform' },
  hoodie: { cut: 'hoodie', name: 'Paw hoodie' },
  pinafore: { cut: 'pinafore', name: 'Denim pinafore' },
  winter: { cut: 'winter', name: 'Winter knit dress' }
} as const satisfies Record<string, { cut: Cut; name: string }>;
export type Outfit = keyof typeof WARDROBE;
export const OUTFITS = Object.keys(WARDROBE) as Outfit[];

/** How the Outfits window sorts them. */
export const GROUPS: readonly { name: string; cuts: readonly Cut[] }[] = [
  { name: 'Dresses', cuts: ['dress', 'winter'] },
  { name: 'Vests', cuts: ['vest'] },
  { name: 'Everything else', cuts: ['sailor', 'hoodie', 'pinafore'] }
];

export function isOutfit(v: unknown): v is Outfit {
  return (OUTFITS as readonly unknown[]).includes(v);
}

export function isAsDrawn(o: Outfit): boolean {
  return o === WARDROBE[o].cut;
}
