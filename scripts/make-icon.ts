// Writes resources/mochi.ico from the tray cat head. Run: npx.cmd tsx scripts/make-icon.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ICON_SIZES, encodeIco } from '../src/main/icon-file';
import { trayIconBitmap } from '../src/main/tray-icon';

const out = join(__dirname, '..', 'resources', 'mochi.ico');
const ico = encodeIco(ICON_SIZES.map((size) => ({ size, bgra: trayIconBitmap(size) })));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, ico);
console.log(`Wrote ${out} (${ico.length} bytes, sizes ${ICON_SIZES.join(', ')})`);
