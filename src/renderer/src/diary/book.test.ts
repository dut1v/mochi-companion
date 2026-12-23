import { describe, expect, it } from 'vitest';
import type { DiaryView } from '../../../shared/types';
import { Book, dayTitle } from './book';

const view = (days: string[], waiting: string | null = null): DiaryView => ({ pages: days.map((day) => ({ day, text: `page ${day}` })), waiting, persistent: true });
const THREE = view(['2026-12-20', '2026-12-21', '2026-12-23']);

describe('dayTitle', () => {
  it('names the day, and the year only when it is another one', () => {
    expect(dayTitle('2026-12-23', 2026)).toBe('Wednesday, December 23');
    expect(dayTitle('2026-12-23', 2027)).toBe('Wednesday, December 23, 2026');
  });
});

describe('Book', () => {
  it('opens at the last page; the cover lies before the first one', () => {
    const b = new Book(THREE);
    expect(b.page?.day).toBe('2026-12-23');
    expect([b.number, b.count, b.canBack, b.canForward]).toEqual([3, 3, true, false]);
    b.turn(-1);
    b.turn(-1);
    expect(b.page?.day).toBe('2026-12-20');
    b.turn(-1);
    expect(b.page).toBeNull();
    expect([b.number, b.canBack, b.canForward]).toEqual([0, false, true]);
  });

  it('does not turn past the ends', () => {
    const b = new Book(THREE);
    expect(b.turn(1)).toBe(false);
    expect(b.number).toBe(3);
    expect(b.turn(-10)).toBe(true);
    expect(b.number).toBe(0);
    expect(b.turn(-1)).toBe(false);
    expect(b.turn(99)).toBe(true);
    expect(b.number).toBe(3);
  });

  it('an empty diary is only a cover', () => {
    const b = new Book(view([]));
    expect(b.page).toBeNull();
    expect([b.count, b.canBack, b.canForward]).toEqual([0, false, false]);
  });

  it('stays on the page being read when a new one is added', () => {
    const b = new Book(THREE);
    b.turn(-1);
    b.update(view(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23']));
    expect(b.page?.day).toBe('2026-12-21');
    expect(b.count).toBe(4);
  });

  it('shows the page next to the one that was torn out', () => {
    const b = new Book(THREE);
    b.turn(-1);
    b.update(view(['2026-12-20', '2026-12-23']));
    expect(b.page?.day).toBe('2026-12-23');
    b.update(view(['2026-12-20']));
    expect(b.page?.day).toBe('2026-12-20');
    b.update(view([]));
    expect(b.page).toBeNull();
  });

  it('an open cover opens at the first page that is written', () => {
    const b = new Book(view([], '2026-12-22'));
    expect(b.waiting).toBe('2026-12-22');
    b.update(view(['2026-12-22']));
    expect(b.page?.day).toBe('2026-12-22');
    expect(b.waiting).toBeNull();
  });

  it('a cover the user turned back to stays', () => {
    const b = new Book(view(['2026-12-21']));
    b.turn(-1);
    b.update(view(['2026-12-21', '2026-12-22']));
    expect(b.page).toBeNull();
  });
});
