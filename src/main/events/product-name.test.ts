import { describe, expect, it } from 'vitest';
import { readProductName } from './win32';

/** One String entry of a version block: wLength, wValueLength, wType, key, padding to 4 bytes, value. */
function entry(key: string, value: string, lengthInChars = value.length + 1): Buffer {
  const k = Buffer.from(`${key}\0`, 'utf16le');
  const head = 6 + k.length;
  const pad = (4 - (head % 4)) % 4;
  const v = Buffer.from(`${value}\0`, 'utf16le');
  const out = Buffer.alloc(head + pad + v.length);
  out.writeUInt16LE(out.length, 0);
  out.writeUInt16LE(lengthInChars, 2);
  out.writeUInt16LE(1, 4);
  k.copy(out, 6);
  v.copy(out, head + pad);
  return out;
}

const align = (b: Buffer): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);

describe('readProductName', () => {
  it('reads the value among other entries', () => {
    const info = Buffer.concat([align(entry('FileDescription', 'x')), align(entry('ProductName', 'Stardew Valley')), entry('ProductVersion', '1.6')]);
    expect(readProductName(info)).toBe('Stardew Valley');
  });
  it('is null without the entry, with an empty one, and when the length runs over the end', () => {
    expect(readProductName(align(entry('FileDescription', 'x')))).toBeNull();
    expect(readProductName(entry('ProductName', '', 0))).toBeNull();
    expect(readProductName(entry('ProductName', '   '))).toBeNull();
    expect(readProductName(entry('ProductName', 'abc', 500))).toBeNull();
    expect(readProductName(Buffer.alloc(0))).toBeNull();
  });
});
