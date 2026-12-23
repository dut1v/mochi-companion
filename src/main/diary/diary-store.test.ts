import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDiaryStore } from './diary-store';

let dir: string;
let path: string;
let lines: string[];
const log = (l: string): void => void lines.push(l);
const open = () => openDiaryStore(path, log);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mochi-diary-'));
  path = join(dir, 'diary.json');
  lines = [];
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('DiaryStore', () => {
  it('starts empty without a file and writes nothing until something changed', () => {
    const s = open();
    expect(s.persistent).toBe(true);
    expect(s.pages()).toEqual([]);
    s.flush();
    expect(readdirSync(dir)).toEqual([]);
  });

  it('keeps tallies and pages across a reopen', () => {
    const s = open();
    const d = s.day('2026-12-23');
    d.pets = 2;
    d.games['Hades'] = 60_000;
    d.outfit = 'Sailor uniform';
    s.touch();
    expect(s.firstSeen('Hades', '2026-12-23')).toBe('2026-12-23');
    s.addPage('2026-12-22', 'They came back.');
    s.peekedOn = '2026-12-23';
    s.flush();
    const again = open();
    expect(again.day('2026-12-23')).toMatchObject({ pets: 2, games: { Hades: 60_000 }, outfit: 'Sailor uniform', closed: false });
    expect(again.pages()).toEqual([{ day: '2026-12-22', text: 'They came back.' }]);
    expect(again.day('2026-12-22').closed).toBe(true);
    expect(again.firstSeen('Hades', '2026-12-30')).toBe('2026-12-23');
    expect(again.peekedOn).toBe('2026-12-23');
  });

  it('does not write again when nothing changed since the last flush', () => {
    const s = open();
    s.day('2026-12-23').pets = 1;
    s.touch();
    s.flush();
    writeFileSync(path, 'sentinel');
    s.flush();
    expect(readFileSync(path, 'utf8')).toBe('sentinel');
  });

  it('keeps pages in order of days, whatever order they were written in', () => {
    const s = open();
    s.addPage('2026-12-22', 'b');
    s.addPage('2026-12-20', 'a');
    expect(s.pages().map((p) => p.day)).toEqual(['2026-12-20', '2026-12-22']);
  });

  it('a torn page is gone and its day stays closed', () => {
    const s = open();
    s.addPage('2026-12-22', 'secret');
    expect(s.tear('2026-12-22')).toBe(true);
    expect(s.tear('2026-12-22')).toBe(false);
    s.flush();
    const again = open();
    expect(again.pages()).toEqual([]);
    expect(again.day('2026-12-22').closed).toBe(true);
    expect(readFileSync(path, 'utf8')).not.toContain('secret');
  });

  it('keeps the last 14 closed tallies, and every page and open day', () => {
    const s = open();
    s.day('2026-11-01').pets = 1; // never closed
    for (let d = 1; d <= 16; d++) s.addPage(`2026-12-${String(d).padStart(2, '0')}`, `page ${d}`);
    s.flush();
    const again = open();
    const left = [...again.days().keys()].sort();
    expect(left).toHaveLength(15);
    expect(left.slice(0, 2)).toEqual(['2026-11-01', '2026-12-03']);
    expect(again.pages()).toHaveLength(16);
  });

  it('clear forgets everything, on the disk too', () => {
    const s = open();
    s.addPage('2026-12-22', 'secret');
    s.firstSeen('Hades', '2026-12-22');
    s.day('2026-12-23').pets = 3;
    s.clear();
    s.flush();
    expect(s.pages()).toEqual([]);
    expect(s.days().size).toBe(0);
    const text = readFileSync(path, 'utf8');
    expect(text).not.toContain('secret');
    expect(text).not.toContain('Hades');
  });

  it('moves a broken file aside and starts fresh', () => {
    writeFileSync(path, '{ broken');
    const s = open();
    expect(s.persistent).toBe(true);
    s.addPage('2026-12-22', 'x');
    s.flush();
    const names = readdirSync(dir);
    const aside = names.find((n) => n.startsWith('diary.json.broken-'));
    expect(aside).toBeDefined();
    expect(readFileSync(join(dir, aside!), 'utf8')).toBe('{ broken');
    expect(open().pages()).toHaveLength(1);
    expect(lines).toEqual(['[diary] the diary file was broken, moved aside and started fresh']);
  });

  it('never touches a file from a newer version', () => {
    const newer = JSON.stringify({ version: 2, pages: [{ day: '2026-12-22', text: 'x' }] });
    writeFileSync(path, newer);
    const s = open();
    expect(s.persistent).toBe(false);
    s.addPage('2026-12-23', 'y');
    s.flush();
    expect(readFileSync(path, 'utf8')).toBe(newer);
    expect(readdirSync(dir)).toEqual(['diary.json']);
  });

  it('drops fields that make no sense and keeps the rest', () => {
    writeFileSync(path, JSON.stringify({
      version: 1,
      days: {
        '2026-12-22': { activeMs: -5, games: { Hades: 1000, Bad: 'x' }, pets: 1.5, pokes: 3, chats: 'no', lateUntil: 7, outfit: 5, closed: 'yes' },
        yesterday: { pets: 1 },
        '2026-12-23': null
      },
      pages: [{ day: '2026-12-21', text: 'ok' }, { day: 'x', text: 'bad day' }, { day: '2026-12-20' }, null],
      seen: { Hades: '2026-12-01', Other: 4 },
      peekedOn: 9
    }));
    const s = open();
    expect([...s.days().keys()]).toEqual(['2026-12-22']);
    expect(s.day('2026-12-22')).toEqual({ activeMs: 0, games: { Hades: 1000 }, pets: 0, pokes: 3, chats: 0, lateUntil: null, outfit: null, closed: false });
    expect(s.pages()).toEqual([{ day: '2026-12-21', text: 'ok' }]);
    expect(s.firstSeen('Other', '2026-12-23')).toBe('2026-12-23');
    expect(s.peekedOn).toBeNull();
  });

  it('a failed write is one log line, and the next flush tries again', () => {
    const s = openDiaryStore(join(dir, 'no', 'such', 'diary.json'), log);
    writeFileSync(join(dir, 'no'), 'a file where the folder should be');
    s.addPage('2026-12-22', 'x');
    s.flush();
    s.flush();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[diary\] could not be saved: /);
    expect(lines[0]).not.toContain('2026-12-22');
    rmSync(join(dir, 'no'));
    s.flush();
    expect(statSync(join(dir, 'no', 'such', 'diary.json')).size).toBeGreaterThan(0);
  });
});
