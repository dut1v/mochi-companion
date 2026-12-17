import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

function lines(file: string): string[] {
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('#'));
}
const name = (line: string) => line.split(/[<>=!~ ]/)[0]!.toLowerCase();

describe('helper requirements files', () => {
  it('base requirements have no NVIDIA packages and no test tools', () => {
    const base = lines('helper/requirements.txt');
    expect(base.length).toBeGreaterThan(0);
    expect(base.filter((l) => /nvidia|pytest|httpx/i.test(l))).toEqual([]);
    expect(base.map(name)).toEqual(['fastapi', 'uvicorn', 'kokoro-onnx', 'faster-whisper', 'av', 'numpy']);
  });
  it('cuda requirements are exactly the two NVIDIA packages', () => {
    expect(lines('helper/requirements-cuda.txt')).toEqual(['nvidia-cublas-cu12>=12.4', 'nvidia-cudnn-cu12==9.*']);
  });
  it('dev requirements include both files and the test tools', () => {
    const dev = lines('helper/requirements-dev.txt');
    expect(dev).toContain('-r requirements.txt');
    expect(dev).toContain('-r requirements-cuda.txt');
    expect(dev.map(name)).toEqual(expect.arrayContaining(['pytest', 'httpx']));
  });
});
