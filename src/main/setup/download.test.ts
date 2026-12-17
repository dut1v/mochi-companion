import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Socket } from 'node:net';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadFile, DownloadError, type DownloadErrorCode } from './download';

const DATA = randomBytes(200_000);
const SHA = createHash('sha256').update(DATA).digest('hex');
const local = (u: URL) => u.hostname === '127.0.0.1';

type Handler = (req: IncomingMessage, res: ServerResponse) => void;
let server: Server;
let sockets: Socket[];
let requests: IncomingMessage[];
let base: string;
let dir: string;
let dest: string;

async function serve(handler: Handler): Promise<void> {
  requests = [];
  sockets = [];
  server = createServer((req, res) => {
    requests.push(req);
    handler(req, res);
  });
  server.on('connection', (s) => sockets.push(s));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** A server that honours Range like a real file host. */
const rangeServer: Handler = (req, res) => {
  const m = /^bytes=(\d+)-$/.exec(req.headers.range ?? '');
  if (!m) {
    res.writeHead(200, { 'Content-Length': DATA.length });
    res.end(DATA);
    return;
  }
  const from = Number(m[1]);
  if (from >= DATA.length) {
    res.writeHead(416, { 'Content-Range': `bytes */${DATA.length}` });
    res.end();
    return;
  }
  res.writeHead(206, { 'Content-Length': DATA.length - from, 'Content-Range': `bytes ${from}-${DATA.length - 1}/${DATA.length}` });
  res.end(DATA.subarray(from));
};

async function failsWith(p: Promise<void>, code: DownloadErrorCode): Promise<void> {
  const err = await p.then(
    () => null,
    (e: unknown) => e
  );
  expect(err).toBeInstanceOf(DownloadError);
  expect((err as DownloadError).code).toBe(code);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mochi-dl-'));
  dest = join(dir, 'file.bin');
});
afterEach(async () => {
  for (const s of sockets ?? []) s.destroy();
  await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
  rmSync(dir, { recursive: true, force: true });
});

describe('downloadFile', () => {
  it('a .part that cannot be written fails the download instead of passing as done', async () => {
    await serve(rangeServer);
    mkdirSync(`${dest}.part`); // opening it as a file fails
    await failsWith(downloadFile({ url: `${base}/f`, dest, allowHost: local }), 'network');
    expect(existsSync(dest)).toBe(false);
  });

  it('a server that stops sending fails after the stall time and keeps what arrived', async () => {
    await serve((_req, res) => {
      res.writeHead(200, { 'Content-Length': DATA.length });
      res.write(DATA.subarray(0, 50_000)); // then nothing, connection stays open
    });
    await failsWith(downloadFile({ url: `${base}/f`, dest, allowHost: local, stallMs: 200 }), 'network');
    expect(statSync(`${dest}.part`).size).toBe(50_000);
    expect(existsSync(dest)).toBe(false);
  });

  it('creates the destination folder when it does not exist yet', async () => {
    await serve(rangeServer);
    const deep = join(dir, 'a', 'b', 'file.bin');
    await downloadFile({ url: `${base}/f`, dest: deep, allowHost: local });
    expect(readFileSync(deep).equals(DATA)).toBe(true);
  });

  it('downloads the whole file, then renames .part to the target', async () => {
    await serve(rangeServer);
    const progress: [number, number | null][] = [];
    await downloadFile({ url: `${base}/f`, dest, sha256: SHA, allowHost: local, onProgress: (r, t) => progress.push([r, t]) });
    expect(readFileSync(dest).equals(DATA)).toBe(true);
    expect(existsSync(`${dest}.part`)).toBe(false);
    expect(progress.at(-1)).toEqual([200_000, 200_000]);
  });

  it('resumes a .part with a Range request', async () => {
    await serve(rangeServer);
    writeFileSync(`${dest}.part`, DATA.subarray(0, 1000));
    const progress: [number, number | null][] = [];
    await downloadFile({ url: `${base}/f`, dest, allowHost: local, onProgress: (r, t) => progress.push([r, t]) });
    expect(requests).toHaveLength(1);
    expect(requests[0]!.headers.range).toBe('bytes=1000-');
    expect(readFileSync(dest).equals(DATA)).toBe(true);
    expect(progress.at(-1)).toEqual([200_000, 200_000]);
  });

  it('starts over when the server ignores Range (200), never glues the pieces', async () => {
    await serve((_req, res) => {
      res.writeHead(200, { 'Content-Length': DATA.length });
      res.end(DATA);
    });
    writeFileSync(`${dest}.part`, DATA.subarray(0, 1000));
    await downloadFile({ url: `${base}/f`, dest, allowHost: local });
    expect(readFileSync(dest).equals(DATA)).toBe(true);
  });

  it('a wrong checksum leaves neither the file nor the .part', async () => {
    await serve(rangeServer);
    await failsWith(downloadFile({ url: `${base}/f`, dest, sha256: '0'.repeat(64), allowHost: local }), 'checksum');
    expect(existsSync(dest)).toBe(false);
    expect(existsSync(`${dest}.part`)).toBe(false);
  });

  it('cancelling keeps what arrived in the .part and never makes the target', async () => {
    await serve((_req, res) => {
      res.writeHead(200, { 'Content-Length': DATA.length });
      res.write(DATA.subarray(0, 50_000)); // then hangs, like a stalled connection
    });
    const ctl = new AbortController();
    await failsWith(
      downloadFile({ url: `${base}/f`, dest, allowHost: local, signal: ctl.signal, onProgress: (r) => r > 0 && ctl.abort() }),
      'aborted'
    );
    expect(existsSync(dest)).toBe(false);
    const size = statSync(`${dest}.part`).size;
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThan(200_000);
  });

  it('a connection that drops early is a network error and the .part stays for the next try', async () => {
    await serve((_req, res) => {
      res.writeHead(200, { 'Content-Length': DATA.length });
      res.write(DATA.subarray(0, 50_000), () => res.socket?.destroy());
    });
    await failsWith(downloadFile({ url: `${base}/f`, dest, allowHost: local }), 'network');
    expect(existsSync(dest)).toBe(false);
    expect(existsSync(`${dest}.part`)).toBe(true);
  });

  it('by default refuses anything but https to the allowed hosts, before any request', async () => {
    await serve(rangeServer);
    await failsWith(downloadFile({ url: `${base}/f`, dest }), 'host');
    expect(requests).toHaveLength(0);
  });

  it('refuses a redirect to a host that is not allowed', async () => {
    await serve((_req, res) => {
      res.writeHead(302, { Location: 'http://evil.example/f' });
      res.end();
    });
    await failsWith(downloadFile({ url: `${base}/f`, dest, allowHost: local }), 'host');
  });

  it('follows an allowed redirect', async () => {
    await serve((req, res) => {
      if (req.url === '/f') {
        res.writeHead(302, { Location: '/real' });
        res.end();
      } else rangeServer(req, res);
    });
    await downloadFile({ url: `${base}/f`, dest, allowHost: local });
    expect(readFileSync(dest).equals(DATA)).toBe(true);
  });

  it('an HTTP error status is an http error', async () => {
    await serve((_req, res) => {
      res.writeHead(404);
      res.end();
    });
    await failsWith(downloadFile({ url: `${base}/f`, dest, allowHost: local }), 'http');
  });

  it('a .part that is already whole (416) is fetched again from the start', async () => {
    await serve(rangeServer);
    writeFileSync(`${dest}.part`, DATA);
    await downloadFile({ url: `${base}/f`, dest, sha256: SHA, allowHost: local });
    expect(readFileSync(dest).equals(DATA)).toBe(true);
  });
});
