import { describe, expect, it } from 'vitest';
import { isAllowedPermission } from './permissions';

describe('isAllowedPermission', () => {
  it('allows audio-only media from the overlay', () => expect(isAllowedPermission('media', ['audio'], true)).toBe(true));
  it('denies audio + video', () => expect(isAllowedPermission('media', ['audio', 'video'], true)).toBe(false));
  it('denies empty media types', () => expect(isAllowedPermission('media', [], true)).toBe(false));
  it('denies undefined media types', () => expect(isAllowedPermission('media', undefined, true)).toBe(false));
  it('denies other permissions', () => expect(isAllowedPermission('notifications', ['audio'], true)).toBe(false));
  it('denies requests not from the overlay', () => expect(isAllowedPermission('media', ['audio'], false)).toBe(false));
});
