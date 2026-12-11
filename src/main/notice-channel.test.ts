import { describe, expect, it } from 'vitest';
import type { Notice } from '../shared/types';
import { createNoticeChannel } from './notice-channel';

const n = (text: string): Notice => ({ text, emotion: 'sad' });

describe('notice channel', () => {
  it('queues until ready', () => {
    const sent: Notice[] = [];
    const ch = createNoticeChannel((x) => sent.push(x));
    ch.post(n('a'));
    ch.post(n('b'));
    expect(sent).toEqual([]);
    ch.setReady(true);
    expect(sent).toEqual([n('a'), n('b')]);
  });
  it('sends immediately when ready', () => {
    const sent: Notice[] = [];
    const ch = createNoticeChannel((x) => sent.push(x));
    ch.setReady(true);
    ch.post(n('a'));
    expect(sent).toEqual([n('a')]);
  });
  it('queues again after setReady(false)', () => {
    const sent: Notice[] = [];
    const ch = createNoticeChannel((x) => sent.push(x));
    ch.setReady(true);
    ch.setReady(false);
    ch.post(n('a'));
    expect(sent).toEqual([]);
    ch.setReady(true);
    expect(sent).toEqual([n('a')]);
  });
  it('keeps only the last 3 queued', () => {
    const sent: Notice[] = [];
    const ch = createNoticeChannel((x) => sent.push(x));
    for (const t of ['a', 'b', 'c', 'd', 'e']) ch.post(n(t));
    ch.setReady(true);
    expect(sent.map((x) => x.text)).toEqual(['c', 'd', 'e']);
  });
});
