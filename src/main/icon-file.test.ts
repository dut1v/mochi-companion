import { describe, expect, it } from 'vitest';
import { ICON_SIZES, encodeIco } from './icon-file';

function image(size: number, firstRowFill: number): { size: number; bgra: Buffer } {
  const bgra = Buffer.alloc(size * size * 4);
  // Mark the left-bottom pixel (x=0, y=size-1) with 1,2,3,4 and the top-left with the fill.
  const bottomLeft = (size - 1) * size * 4;
  bgra.set([1, 2, 3, 4], bottomLeft);
  bgra.set([firstRowFill, 0, 0, 255], 0);
  return { size, bgra };
}

describe('encodeIco', () => {
  it('lists the sizes the icon needs', () => {
    expect([...ICON_SIZES]).toEqual([16, 24, 32, 48, 64, 128, 256]);
  });

  it('encodes a valid ICO', () => {
    const ico = encodeIco([image(16, 9), image(32, 9)]);
    expect([...ico.subarray(0, 6)]).toEqual([0, 0, 1, 0, 2, 0]);

    // entry 1
    expect(ico[6]).toBe(16);
    expect(ico[7]).toBe(16);
    expect(ico.readUInt16LE(10)).toBe(1); // planes
    expect(ico.readUInt16LE(12)).toBe(32); // bpp
    const size1 = 40 + 16 * 16 * 4 + 16 * 4; // header + pixels + AND mask (16 bits -> 4 bytes/row)
    expect(ico.readUInt32LE(14)).toBe(size1);
    const off1 = ico.readUInt32LE(18);
    expect(off1).toBe(6 + 2 * 16);

    // entry 2 follows the first
    expect(ico[22]).toBe(32);
    expect(ico.readUInt32LE(30)).toBe(40 + 32 * 32 * 4 + 32 * 4);
    expect(ico.readUInt32LE(34)).toBe(off1 + size1);

    // BITMAPINFOHEADER of entry 1
    expect(ico.readUInt32LE(off1)).toBe(40);
    expect(ico.readInt32LE(off1 + 4)).toBe(16);
    expect(ico.readInt32LE(off1 + 8)).toBe(32);
    expect(ico.readUInt16LE(off1 + 12)).toBe(1);
    expect(ico.readUInt16LE(off1 + 14)).toBe(32);

    // first pixel in the data is the bottom-left pixel of the image
    expect([...ico.subarray(off1 + 40, off1 + 44)]).toEqual([1, 2, 3, 4]);
    // last pixel row of the data is the top row of the image
    const lastRow = off1 + 40 + 15 * 16 * 4;
    expect([...ico.subarray(lastRow, lastRow + 4)]).toEqual([9, 0, 0, 255]);
    // AND mask is zeros, file ends right after it
    expect(ico.subarray(off1 + 40 + 16 * 16 * 4, off1 + size1).every((b) => b === 0)).toBe(true);
    expect(ico.length).toBe(off1 + size1 + 40 + 32 * 32 * 4 + 32 * 4);
  });

  it('writes 256 as 0 in the entry', () => {
    const ico = encodeIco([{ size: 256, bgra: Buffer.alloc(256 * 256 * 4) }]);
    expect(ico[6]).toBe(0);
    expect(ico[7]).toBe(0);
  });

  it('rejects a bitmap of the wrong length', () => {
    expect(() => encodeIco([{ size: 16, bgra: Buffer.alloc(10) }])).toThrow();
  });
});
