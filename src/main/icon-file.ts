// Packs BGRA bitmaps into a Windows .ico (32-bit BMP entries), used for the shortcut icon.

export const ICON_SIZES = [16, 24, 32, 48, 64, 128, 256] as const; // 256: the installer build needs it

const HEADER_BYTES = 6;
const ENTRY_BYTES = 16;
const INFO_HEADER_BYTES = 40;

/** `bgra` is top-down, size*size*4 bytes. The result has one 32-bit BMP entry per image. */
export function encodeIco(images: { size: number; bgra: Buffer }[]): Buffer {
  const parts: Buffer[] = [];
  const entries: Buffer[] = [];
  let offset = HEADER_BYTES + ENTRY_BYTES * images.length;

  for (const { size, bgra } of images) {
    if (bgra.length !== size * size * 4) {
      throw new Error(`bitmap for size ${size} has ${bgra.length} bytes, expected ${size * size * 4}`);
    }
    const maskRow = Math.ceil(size / 32) * 4; // 1 bit per pixel, rows padded to 4 bytes
    const data = Buffer.alloc(INFO_HEADER_BYTES + size * size * 4 + maskRow * size);
    data.writeUInt32LE(INFO_HEADER_BYTES, 0);
    data.writeInt32LE(size, 4);
    data.writeInt32LE(size * 2, 8); // XOR bitmap plus AND mask
    data.writeUInt16LE(1, 12);
    data.writeUInt16LE(32, 14);
    data.writeUInt32LE(size * size * 4, 20);
    for (let y = 0; y < size; y++) {
      const src = (size - 1 - y) * size * 4; // bottom row first
      bgra.copy(data, INFO_HEADER_BYTES + y * size * 4, src, src + size * 4);
    }
    // AND mask stays zero: the alpha channel carries the transparency.

    const entry = Buffer.alloc(ENTRY_BYTES);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    parts.push(data);
    offset += data.length;
  }

  const header = Buffer.alloc(HEADER_BYTES);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  return Buffer.concat([header, ...entries, ...parts]);
}
