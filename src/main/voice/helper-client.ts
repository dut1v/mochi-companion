import type { HelperHealth, SttResult } from '../../shared/types';

export class HelperError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'HelperError';
  }
}

export interface TtsRequest {
  text: string;
  voice: string;
  speed: number;
}
export interface HelperClient {
  /** null: unreachable, not 200, or not a neko helper. */
  health(): Promise<HelperHealth | null>;
  tts(req: TtsRequest, signal: AbortSignal): Promise<Uint8Array>;
  stt(audio: Uint8Array, signal: AbortSignal): Promise<SttResult>;
  /** Frees Whisper's VRAM. false on any error. */
  sttUnload(): Promise<boolean>;
  /** Loads Whisper again. false on any error. */
  sttLoad(): Promise<boolean>;
}

const HEALTH_TIMEOUT_MS = 1500;
const STT_UNLOAD_TIMEOUT_MS = 10_000;
const STT_LOAD_TIMEOUT_MS = 60_000;

async function failure(res: Response): Promise<HelperError> {
  let message = `helper returned HTTP ${res.status}`;
  try {
    const body = (await res.json()) as { error?: unknown };
    if (typeof body.error === 'string') message = body.error;
  } catch {
    // keep the generic message
  }
  return new HelperError(res.status, message);
}

export function createHelperClient(baseUrl: string, fetchFn: typeof fetch = fetch): HelperClient {
  async function post(path: string, timeoutMs: number): Promise<boolean> {
    try {
      const res = await fetchFn(`${baseUrl}${path}`, { method: 'POST', signal: AbortSignal.timeout(timeoutMs) });
      return res.ok;
    } catch {
      return false;
    }
  }
  return {
    sttUnload: () => post('/stt/unload', STT_UNLOAD_TIMEOUT_MS),
    sttLoad: () => post('/stt/load', STT_LOAD_TIMEOUT_MS),
    async health() {
      try {
        const res = await fetchFn(`${baseUrl}/health`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
        if (!res.ok) return null;
        const body = (await res.json()) as HelperHealth;
        return body && body.service === 'neko-helper' ? body : null;
      } catch {
        return null;
      }
    },
    async tts(req, signal) {
      const res = await fetchFn(`${baseUrl}/tts`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(req),
        signal
      });
      if (!res.ok) throw await failure(res);
      return new Uint8Array(await res.arrayBuffer());
    },
    async stt(audio, signal) {
      const res = await fetchFn(`${baseUrl}/stt`, {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream' },
        body: audio as BodyInit,
        signal
      });
      if (!res.ok) throw await failure(res);
      return (await res.json()) as SttResult;
    }
  };
}
