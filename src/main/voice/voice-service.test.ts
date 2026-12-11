import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared/settings';
import { NOTICE_NO_VOICE } from '../../shared/notices';
import type { HelperHealth } from '../../shared/types';
import type { HelperClient } from './helper-client';
import { VoiceService } from './voice-service';

const health = (ttsReady: boolean, sttReady = true): HelperHealth => ({
  service: 'neko-helper',
  version: 1,
  tts: { ready: ttsReady, error: ttsReady ? null : 'boom' },
  stt: { ready: sttReady, device: 'cuda', model: 'medium', error: null }
});
const client = (): HelperClient => ({
  health: vi.fn(),
  tts: vi.fn(async () => new Uint8Array([1])),
  stt: vi.fn()
});

describe('VoiceService', () => {
  it('starts as starting and becomes ready', () => {
    const s = new VoiceService(client(), DEFAULT_SETTINGS.voice);
    expect(s.status).toBe('starting');
    s.setHealth(health(true));
    expect(s.status).toBe('ready');
    expect(s.ttsReady).toBe(true);
    expect(s.sttReady).toBe(true);
    expect(s.startupNotice()).toBeNull();
  });
  it('failed helper', () => {
    const s = new VoiceService(client(), DEFAULT_SETTINGS.voice);
    s.setHealth(null);
    expect(s.status).toBe('failed');
    expect(s.ttsReady).toBe(false);
    expect(s.sttReady).toBe(false);
    expect(s.startupNotice()).toEqual(NOTICE_NO_VOICE);
  });
  it('tts not ready', () => {
    const s = new VoiceService(client(), DEFAULT_SETTINGS.voice);
    s.setHealth(health(false));
    expect(s.ttsReady).toBe(false);
    expect(s.startupNotice()).toEqual(NOTICE_NO_VOICE);
  });
  it('disabled', () => {
    const s = new VoiceService(client(), { ...DEFAULT_SETTINGS.voice, enabled: false });
    expect(s.status).toBe('disabled');
    expect(s.startupNotice()).toBeNull();
  });
  it('tts uses the configured voice and speed', async () => {
    const c = client();
    const s = new VoiceService(c, { ...DEFAULT_SETTINGS.voice, voice: 'af_bella', speed: 1.1 });
    const signal = new AbortController().signal;
    await s.tts('Hi', signal);
    expect(c.tts).toHaveBeenCalledWith({ text: 'Hi', voice: 'af_bella', speed: 1.1 }, signal);
  });
});
