import { beforeEach, describe, expect, it } from 'vitest';
import { HideSchedule } from './hide-schedule';

describe('HideSchedule', () => {
  let t = 0;
  let s: HideSchedule;
  beforeEach(() => {
    t = 0;
    s = new HideSchedule(() => t);
  });

  it('text only', () => expect(s.textDone(4000, false)).toBe(4000));

  it('long text, short sound: the text timer wins', () => {
    expect(s.textDone(4000, true)).toBeNull();
    t = 1000;
    expect(s.audioDone(1500)).toBe(3000);
  });

  it('short text, long sound: the sound tail wins', () => {
    s.textDone(4000, true);
    t = 3800;
    expect(s.audioDone(1500)).toBe(1500);
  });

  it('audioDone with nothing waiting is ignored', () => expect(s.audioDone(1500)).toBeNull());

  it('finish without waiting, then a late audioDone is ignored', () => {
    s.textDone(4000, false);
    expect(s.audioDone(1500)).toBeNull();
  });

  it('a second audioDone after the first is ignored', () => {
    s.textDone(4000, true);
    expect(s.audioDone(1500)).toBe(4000);
    expect(s.audioDone(1500)).toBeNull();
  });

  it('reset clears a wait', () => {
    s.textDone(4000, true);
    s.reset();
    expect(s.audioDone(1500)).toBeNull();
  });
});
