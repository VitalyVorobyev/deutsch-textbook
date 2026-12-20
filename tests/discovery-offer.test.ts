/**
 * Heute's one optional Entdecken piece (ADR 0031): the selection rule, when a piece counts as read,
 * the read record's merge, the snapshot v11 contract and the store key it is kept under.
 *
 * The store is driven through `__setCommitBatchForTests` with an in-memory map, as
 * tests/reports.test.ts does, so nothing here opens an IndexedDB; the seam is restored after each
 * test because `bun test` runs every file in one process.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import * as store from '../src/lib/store';
import { __resetProfileStateCacheForTests } from '../src/lib/profile';
import { parseProgressSnapshot } from '../src/lib/snapshot-schema';
import {
  discoveryOfferFor,
  markRead,
  mergeDiscoveryRead,
  type DiscoveryPieceRef,
} from '../src/lib/discovery-offer';
import {
  germanWordCount,
  isRead,
  MIN_READ_MS,
  minReadMs,
  READ_WORDS_PER_MINUTE,
} from '../src/lib/discovery-read';

const piece = (id: string): DiscoveryPieceRef => ({
  id,
  level: id.slice(0, 2).toUpperCase(),
  title_de: id,
  title_en: id,
  title_ru: id,
  path: `/entdecken/${id}`,
});

const PIECES = [
  'a1/eins',
  'a1/zwei',
  'a2/drei',
  'a2/vier',
  'a2/fuenf',
  'b1/sechs',
  'b1/sieben',
].map(piece);
const TODAY = '2026-12-19';
const days = (from: number, n: number) =>
  Array.from({ length: n }, (_, i) => `2027-01-${String(from + i).padStart(2, '0')}`);

describe('discoveryOfferFor', () => {
  test('offers a piece at the reached level, never above it', () => {
    for (const day of ['2026-12-19', '2026-12-20', '2026-12-21', '2027-01-05']) {
      expect(discoveryOfferFor(PIECES, 'A2', {}, day)?.level).toBe('A2');
      expect(discoveryOfferFor(PIECES, 'A1', {}, day)?.level).toBe('A1');
    }
  });

  test('falls to a lower level only when the reached level is used up', () => {
    const read = { 'a2/drei': '2026-12-01', 'a2/vier': '2026-12-02', 'a2/fuenf': '2026-12-03' };
    for (const day of days(1, 6)) {
      expect(discoveryOfferFor(PIECES, 'A2', read, day)?.level).toBe('A1');
    }
  });

  test('a piece read on an earlier day is never offered, and nothing left means no offer', () => {
    const read = Object.fromEntries(PIECES.map((p) => [p.id, '2026-12-01']));
    expect(discoveryOfferFor(PIECES, 'B1', read, TODAY)).toBeUndefined();
    delete read['a1/zwei'];
    expect(discoveryOfferFor(PIECES, 'B1', read, TODAY)?.id).toBe('a1/zwei');
  });

  test('consecutive days offer different pieces while more than one is unread', () => {
    // Two unread at the reached level, three, and one there with the level below joining it.
    const oneB1 = { 'b1/sieben': '2026-12-01' };
    for (const read of [{}, oneB1]) {
      const offers = days(1, 14).map((day) => discoveryOfferFor(PIECES, 'B1', read, day)?.id);
      for (let i = 1; i < offers.length; i++) expect(offers[i]).not.toBe(offers[i - 1]);
    }
    const a2 = days(1, 14).map((day) => discoveryOfferFor(PIECES, 'A2', {}, day)?.id);
    for (let i = 1; i < a2.length; i++) expect(a2[i]).not.toBe(a2[i - 1]);
    expect(new Set(a2)).toEqual(new Set(['a2/drei', 'a2/vier', 'a2/fuenf']));
    // The one B1 piece left is still offered, but not every day: A2 shares the rotation with it.
    const withOneB1 = days(1, 14).map((day) => discoveryOfferFor(PIECES, 'B1', oneB1, day)?.level);
    expect(withOneB1).toContain('B1');
    expect(withOneB1).toContain('A2');
    expect(withOneB1).not.toContain('A1');
  });

  test('stable for the day, in any list order', () => {
    for (const day of days(1, 7)) {
      const pick = discoveryOfferFor(PIECES, 'B1', {}, day)?.id;
      expect(discoveryOfferFor([...PIECES].reverse(), 'B1', {}, day)?.id).toBe(pick);
    }
  });

  test('reading another piece today leaves the pick; reading the pick ends the offer for today', () => {
    const pick = discoveryOfferFor(PIECES, 'A2', {}, TODAY)!;
    const other = PIECES.find((p) => p.level === 'A2' && p.id !== pick.id)!;
    expect(discoveryOfferFor(PIECES, 'A2', { [other.id]: TODAY }, TODAY)?.id).toBe(pick.id);
    expect(discoveryOfferFor(PIECES, 'A2', { [pick.id]: TODAY }, TODAY)).toBeUndefined();
    // Tomorrow it is a piece read before, and another A2 piece is offered.
    const tomorrow = discoveryOfferFor(PIECES, 'A2', { [pick.id]: TODAY }, '2026-12-20');
    expect(tomorrow?.level).toBe('A2');
    expect(tomorrow?.id).not.toBe(pick.id);
  });

  test('an unknown reached level limits nothing, and no pieces means no offer', () => {
    expect(discoveryOfferFor(PIECES, undefined, {}, TODAY)?.level).toBe('B1');
    expect(discoveryOfferFor([], 'B1', {}, TODAY)).toBeUndefined();
  });
});

describe('isRead', () => {
  const words = 600;
  const bar = minReadMs(words);

  test('the time bar follows the word count at the assumed speed, with a floor', () => {
    expect(bar).toBe((600 / READ_WORDS_PER_MINUTE) * 60_000);
    expect(minReadMs(10)).toBe(MIN_READ_MS);
    expect(minReadMs(0)).toBe(MIN_READ_MS);
  });

  test('the end reached before the time bar is not reading — a fast scroll to the bottom', () => {
    expect(isRead({ endInView: true, elapsedMs: 3_000, words })).toBe(false);
    expect(isRead({ endInView: true, elapsedMs: bar - 1, words })).toBe(false);
  });

  test('the time spent without reaching the end is not reading — an opened, left piece', () => {
    expect(isRead({ endInView: false, elapsedMs: 10 * bar, words })).toBe(false);
  });

  test('the end in view once the time bar has passed is reading', () => {
    expect(isRead({ endInView: true, elapsedMs: bar, words })).toBe(true);
  });

  test('a piece that fits one screen still waits out the floor', () => {
    expect(isRead({ endInView: true, elapsedMs: 1_000, words: 30 })).toBe(false);
    expect(isRead({ endInView: true, elapsedMs: MIN_READ_MS, words: 30 })).toBe(true);
  });
});

describe('germanWordCount', () => {
  test('counts the German prose, not the word help, the tags or the Markdown', () => {
    const body = [
      '## Ein Titel',
      '',
      'Der **Verein** hat eine Satzung — und zwei Buchstaben: e.V.',
      '',
      '<Bilingual>',
      '<En>**Word help:** *die Satzung* = the constitution</En>',
      '<Ru>устав</Ru>',
      '</Bilingual>',
      '',
      'Mehr dazu [hier](https://example.org/a-b).',
    ].join('\n');
    // Ein Titel · Der Verein hat eine Satzung und zwei Buchstaben e.V. · Mehr dazu hier
    expect(germanWordCount(body)).toBe(2 + 9 + 3);
  });
});

describe('the read record', () => {
  test('markRead keeps the first day', () => {
    const once = markRead({}, 'a1/eins', '2026-12-01');
    expect(markRead(once, 'a1/eins', '2026-12-05')).toBe(once);
    expect(once).toEqual({ 'a1/eins': '2026-12-01' });
  });

  test('merge keeps each earlier day, the same in either direction', () => {
    const a = { 'a1/eins': '2026-12-03', 'a2/drei': '2026-12-01' };
    const b = { 'a1/eins': '2026-12-02', 'b1/sechs': '2026-12-04' };
    const ab = mergeDiscoveryRead(a, b);
    expect(ab).toEqual({
      'a1/eins': '2026-12-02',
      'a2/drei': '2026-12-01',
      'b1/sechs': '2026-12-04',
    });
    expect(mergeDiscoveryRead(b, a)).toEqual(ab);
    expect(mergeDiscoveryRead(ab, ab)).toEqual(ab);
  });
});

const v10 = {
  version: 10,
  exportedAt: '2026-12-19T18:00:00.000Z',
  attempts: [],
  cards: {},
  sessions: [],
  topics: {},
  feedback: {},
  lid: { cards: {}, answers: [], exams: [] },
  reports: [],
  examRuns: [],
};

describe('snapshot v11 discoveryRead', () => {
  test('a v10 file parses with none, and cannot smuggle any past its version', () => {
    expect(parseProgressSnapshot(v10).discoveryRead).toEqual({});
    expect(
      parseProgressSnapshot({ ...v10, discoveryRead: { 'a1/eins': TODAY } }).discoveryRead,
    ).toEqual({});
  });

  test('a v11 file round-trips its record, and one without it reads as none', () => {
    const snapshot = { ...v10, version: 11, discoveryRead: { 'a1/eins': TODAY } };
    expect(parseProgressSnapshot(JSON.parse(JSON.stringify(snapshot)))).toEqual({
      ...snapshot,
      version: 12,
    });
    expect(parseProgressSnapshot({ ...v10, version: 11 }).discoveryRead).toEqual({});
  });

  test('a malformed day rejects the snapshot, as an invalid report does', () => {
    const bad = (record: unknown) => () =>
      parseProgressSnapshot({ ...v10, version: 11, discoveryRead: record });
    expect(bad({ 'a1/eins': 1734600000000 })).toThrow();
    expect(bad({ 'a1/eins': '19.12.2026' })).toThrow();
    expect(bad({ '': TODAY })).toThrow();
  });
});

describe('the discoveryRead store key', () => {
  let db: Map<string, unknown>;
  let restore: (() => void) | undefined;

  beforeEach(() => {
    store.__resetWriteQueueForTests();
    localStorage.clear();
    localStorage.setItem('da:profiles', JSON.stringify([{ id: 'discovery-test', label: 'Test' }]));
    localStorage.setItem('da:profile', 'discovery-test');
    __resetProfileStateCacheForTests();
    db = new Map();
    restore = store.__setCommitBatchForTests(async (key, apply) => {
      db.set(key, apply(db.get(key)));
    });
  });

  afterEach(() => {
    restore?.();
    restore = undefined;
    store.__resetWriteQueueForTests();
    localStorage.clear();
    __resetProfileStateCacheForTests();
  });

  test('marking is idempotent, keeps the first day and touches no other key', async () => {
    await store.markDiscoveryRead('a1/eins', '2026-12-01');
    await store.markDiscoveryRead('a1/eins', '2026-12-05');
    expect(db.get('discoveryRead')).toEqual({ 'a1/eins': '2026-12-01' });
    expect([...db.keys()]).toEqual(['discoveryRead']);
  });

  test('a merged snapshot unions its record with the stored one', async () => {
    db.set('discoveryRead', { 'a1/eins': '2026-12-03' });
    await store.mergeSnapshot({
      ...v10,
      version: 11,
      discoveryRead: { 'a1/eins': '2026-12-02', 'a2/drei': '2026-12-04' },
    });
    expect(db.get('discoveryRead')).toEqual({ 'a1/eins': '2026-12-02', 'a2/drei': '2026-12-04' });
  });
});
