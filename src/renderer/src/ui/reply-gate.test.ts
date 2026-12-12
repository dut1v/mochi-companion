import { describe, expect, it } from 'vitest';
import type { ReplyEvent } from '../../../shared/types';
import { ReplyGate } from './reply-gate';

const text = (requestId: number, delta: string): ReplyEvent => ({ type: 'text', delta, requestId });
const done = (requestId: number): ReplyEvent => ({ type: 'done', text: '', requestId });

describe('ReplyGate', () => {
  it('cancel drops the current turn', () => {
    const g = new ReplyGate();
    const t = g.beginSubmit();
    g.resolve(t, 5);
    g.cancel();
    expect(g.accept(text(5, 'late'))).toEqual([]);
    const t2 = g.beginSubmit();
    g.resolve(t2, 6);
    expect(g.accept(text(6, 'new'))).toEqual([text(6, 'new')]);
  });

  it('drops a stale event that arrives after submit', () => {
    const g = new ReplyGate();
    const t1 = g.beginSubmit();
    g.resolve(t1, 1);
    g.accept(text(1, 'a'));
    const t2 = g.beginSubmit();
    expect(g.accept(text(1, 'late'))).toEqual([]);
    g.resolve(t2, 2);
    expect(g.accept(text(1, 'later'))).toEqual([]);
    expect(g.accept(text(2, 'b'))).toEqual([text(2, 'b')]);
  });

  it('keeps new-turn events that arrive before the id is known, in order', () => {
    const g = new ReplyGate();
    const t1 = g.beginSubmit();
    g.resolve(t1, 1);
    const t2 = g.beginSubmit();
    expect(g.accept(text(2, 'x'))).toEqual([]);
    expect(g.accept(text(2, 'y'))).toEqual([]);
    expect(g.accept(done(2))).toEqual([]);
    expect(g.resolve(t2, 2)).toEqual([text(2, 'x'), text(2, 'y'), done(2)]);
  });

  it('a stale done does not finish the new turn', () => {
    const g = new ReplyGate();
    const t1 = g.beginSubmit();
    g.resolve(t1, 1);
    const t2 = g.beginSubmit();
    expect(g.accept(done(1))).toEqual([]);
    expect(g.resolve(t2, 2)).toEqual([]);
    expect(g.accept(done(1))).toEqual([]);
    expect(g.accept(done(2))).toEqual([done(2)]);
  });

  it('two rapid submits leave only the latest turn', () => {
    const g = new ReplyGate();
    const t1 = g.beginSubmit();
    const t2 = g.beginSubmit();
    g.accept(text(1, 'one'));
    g.accept(text(2, 'two'));
    expect(g.resolve(t1, 1)).toEqual([]);
    expect(g.resolve(t2, 2)).toEqual([text(2, 'two')]);
    expect(g.accept(text(1, 'one-more'))).toEqual([]);
    expect(g.accept(text(2, 'two-more'))).toEqual([text(2, 'two-more')]);
  });

  it('drops events before any submit', () => {
    expect(new ReplyGate().accept(text(1, 'a'))).toEqual([]);
  });
});

describe('ReplyGate.beginMain', () => {
  it('beginMain takes the turn when nothing is pending', () => {
    const g = new ReplyGate();
    expect(g.beginMain(5)).toBe(true);
    expect(g.accept(text(5, 'x'))).toHaveLength(1);
    expect(g.accept(text(4, 'y'))).toHaveLength(0);
  });
  it('a pending submit wins over a main turn', () => {
    const g = new ReplyGate();
    const t = g.beginSubmit();
    expect(g.beginMain(7)).toBe(false);
    expect(g.accept(text(7, 'x'))).toEqual([]);
    expect(g.resolve(t, 8)).toEqual([]);
    expect(g.accept(text(8, 'z'))).toEqual([text(8, 'z')]);
    expect(g.accept(text(7, 'late'))).toEqual([]);
  });
  it('a submit drops the main turn', () => {
    const g = new ReplyGate();
    g.beginMain(5);
    g.beginSubmit();
    expect(g.accept(text(5, 'x'))).toEqual([]);
  });
});
