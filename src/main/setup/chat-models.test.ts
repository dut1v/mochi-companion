import { describe, expect, it } from 'vitest';
import { BIG_CHAT_MODEL, SMALL_CHAT_MODEL } from './chat-models';

describe('chat models', () => {
  it('the big one is the model Mochi was built on', () => {
    expect(BIG_CHAT_MODEL.name).toBe('ornith-1.5:9b');
    expect(BIG_CHAT_MODEL.sizeBytes).toBe(6_600_000_000);
  });
  it('the small one is a different, smaller model with a full tag', () => {
    expect(SMALL_CHAT_MODEL.name).not.toBe(BIG_CHAT_MODEL.name);
    expect(SMALL_CHAT_MODEL.name).toMatch(/^[a-z0-9.\-]+:[a-z0-9.\-_]+$/);
    expect(SMALL_CHAT_MODEL.sizeBytes).toBeGreaterThan(0);
    expect(SMALL_CHAT_MODEL.sizeBytes).toBeLessThan(BIG_CHAT_MODEL.sizeBytes);
  });
});
