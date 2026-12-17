import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import * as http from 'node:http';
import * as https from 'node:https';

/** The only hosts the first-setup downloader talks to (Ollama's installer and uv, plus GitHub's file hosts behind them). */
export const ALLOWED_HOSTS: readonly string[] = ['ollama.com', 'github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'];

export type DownloadErrorCode = 'host' | 'http' | 'checksum' | 'aborted' | 'network';

export class DownloadError extends Error {
  readonly code: DownloadErrorCode;
  constructor(code: DownloadErrorCode, message: string) {
    super(message);
    this.name = 'DownloadError';
    this.code = code;
  }
}

export interface DownloadOptions {
  url: string;
  dest: string;
  sha256?: string;
  onProgress?(received: number, total: number | null): void;
  signal?: AbortSignal;
  /** Default: https: and a hostname in ALLOWED_HOSTS. Checked before the first request and on every redirect. */
  allowHost?(url: URL): boolean;
  maxRedirects?: number;
  /** No byte for this long (ms) fails the request, so a stalled connection never freezes the bar. Default 30 s. */
  stallMs?: number;
}

const STALL_MS = 30_000;

const defaultAllowHost = (u: URL): boolean => u.protocol === 'https:' && ALLOWED_HOSTS.includes(u.hostname);

function partSize(part: string): number {
  try {
    return statSync(part).size;
  } catch {
    return 0;
  }
}

function sha256Of(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(file)
      .on('data', (c) => hash.update(c))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')));
  });
}

/** Total size from a 206 Content-Range ("bytes 1000-199999/200000"), or null. */
function rangeTotal(header: string | undefined): number | null {
  const m = /\/(\d+)\s*$/.exec(header ?? '');
  return m ? Number(m[1]) : null;
}

type Outcome = { kind: 'done' } | { kind: 'redirect'; url: URL } | { kind: 'restart' };

/**
 * One request: streams the body into dest.part (appending on 206, from zero on 200).
 * Resolves when the body is complete and the file is closed.
 */
function fetchOnce(url: URL, part: string, from: number, o: DownloadOptions): Promise<Outcome> {
  return new Promise<Outcome>((resolve, reject) => {
    if (o.signal?.aborted) {
      reject(new DownloadError('aborted', 'cancelled'));
      return;
    }
    const lib = url.protocol === 'https:' ? https : http;
    const headers: Record<string, string> = { 'User-Agent': 'Mochi-Setup' };
    if (from > 0) headers['Range'] = `bytes=${from}-`;
    let settled = false;
    // Set once a body is being written: from then on only the response's close settles, after the file is closed.
    let responding = false;
    let failure: DownloadError | null = null;
    const fail = (err: DownloadError): void => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    const req = lib.get(url, { headers }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        settled = true;
        resolve({ kind: 'redirect', url: new URL(res.headers.location, url) });
        return;
      }
      if (status === 416 && from > 0) {
        res.resume();
        settled = true;
        resolve({ kind: 'restart' });
        return;
      }
      if (status !== 200 && status !== 206) {
        res.resume();
        fail(new DownloadError('http', `HTTP ${status}`));
        return;
      }
      responding = true;
      const append = status === 206;
      let received = append ? from : 0;
      const length = Number(res.headers['content-length']);
      const total = append
        ? (rangeTotal(res.headers['content-range']) ?? (Number.isFinite(length) ? from + length : null))
        : Number.isFinite(length)
          ? length
          : null;
      const file = createWriteStream(part, { flags: append ? 'a' : 'w' });
      let ended = false;
      // Every exit waits for the file to close, so the .part on disk holds everything that arrived.
      const finish = (): void => {
        if (failure) {
          const err = failure;
          file.end(() => fail(err));
          return;
        }
        // A write error can come after the last byte arrived: end() hands it over, and then nothing was saved.
        file.end((err?: Error | null) => {
          const writeFailure = failure ?? (err ? new DownloadError('network', `could not write the file: ${err.message}`) : null);
          if (writeFailure) {
            fail(writeFailure);
            return;
          }
          if (total !== null && received !== total) {
            fail(new DownloadError('network', `connection closed after ${received} of ${total} bytes`));
            return;
          }
          settled = true;
          resolve({ kind: 'done' });
        });
      };
      res.on('data', (chunk: Buffer) => {
        if (failure) return;
        received += chunk.length;
        file.write(chunk);
        o.onProgress?.(received, total);
      });
      res.on('end', () => {
        ended = true;
        finish();
      });
      res.on('aborted', () => {
        if (!failure) failure = new DownloadError('network', 'connection closed early');
      });
      res.on('error', () => {
        if (!failure) failure = new DownloadError('network', 'connection error');
      });
      res.on('close', () => {
        if (!ended) {
          if (!failure) failure = o.signal?.aborted ? new DownloadError('aborted', 'cancelled') : new DownloadError('network', 'connection closed early');
          finish();
        }
      });
      file.on('error', (err) => {
        failure = new DownloadError('network', `could not write the file: ${err.message}`);
        res.destroy();
      });
    });
    const stallMs = o.stallMs ?? STALL_MS;
    req.setTimeout(stallMs, () => req.destroy(new DownloadError('network', `no data for ${Math.round(stallMs / 1000)} s`)));
    const onAbort = (): void => {
      req.destroy(new DownloadError('aborted', 'cancelled'));
    };
    o.signal?.addEventListener('abort', onAbort, { once: true });
    req.on('close', () => o.signal?.removeEventListener('abort', onAbort));
    req.on('error', (err) => {
      if (responding) {
        // The response's close handler finishes up once the file is closed.
        if (!failure) failure = err instanceof DownloadError ? err : o.signal?.aborted ? new DownloadError('aborted', 'cancelled') : new DownloadError('network', err.message);
        return;
      }
      if (err instanceof DownloadError) fail(err);
      else if (o.signal?.aborted) fail(new DownloadError('aborted', 'cancelled'));
      else fail(new DownloadError('network', err.message));
    });
  });
}

/**
 * Downloads url to dest with resume: bytes go to dest.part, which a later call continues with a Range request.
 * dest appears only once the whole file is there (and matches sha256 when given). A cancel or a dropped
 * connection keeps the .part; a wrong checksum deletes it.
 */
export async function downloadFile(o: DownloadOptions): Promise<void> {
  const allowHost = o.allowHost ?? defaultAllowHost;
  const maxRedirects = o.maxRedirects ?? 5;
  const part = `${o.dest}.part`;
  mkdirSync(dirname(o.dest), { recursive: true });
  let url = new URL(o.url);
  let redirects = 0;
  let restarted = false;
  for (;;) {
    if (!allowHost(url)) throw new DownloadError('host', `not an allowed download address: ${url.protocol}//${url.hostname}`);
    const outcome = await fetchOnce(url, part, partSize(part), o);
    if (outcome.kind === 'redirect') {
      if (++redirects > maxRedirects) throw new DownloadError('http', 'too many redirects');
      url = outcome.url;
      continue;
    }
    if (outcome.kind === 'restart') {
      if (restarted) throw new DownloadError('http', 'HTTP 416');
      restarted = true;
      rmSync(part, { force: true });
      continue;
    }
    break;
  }
  if (o.sha256) {
    const got = await sha256Of(part);
    if (got.toLowerCase() !== o.sha256.toLowerCase()) {
      rmSync(part, { force: true });
      throw new DownloadError('checksum', 'the downloaded file does not match its checksum');
    }
  }
  if (existsSync(o.dest)) rmSync(o.dest, { force: true });
  renameSync(part, o.dest);
}
