/**
 * In-app reports of a mistake (ADR 0027): the snapshot v9 contract, the union merge, and the store
 * key they are kept under. Queue intake is tests/queue.test.ts; the control is
 * tests/report-mistake.test.tsx.
 *
 * The store is driven through `__setCommitBatchForTests` with an in-memory map, as
 * tests/lid-progress.test.ts does, so nothing here opens an IndexedDB; the seam is restored after
 * each test because `bun test` runs every file in one process.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import * as store from '../src/lib/store';
import { __resetProfileStateCacheForTests } from '../src/lib/profile';
import { parseProgressSnapshot } from '../src/lib/snapshot-schema';
import { mergeReports, reportText, type LearnerReport } from '../src/lib/reports';

const v8 = {
  version: 8,
  exportedAt: '2026-12-10T18:00:00.000Z',
  attempts: [],
  cards: {},
  sessions: [],
  topics: {},
  feedback: {},
  lid: { cards: {}, answers: [], exams: [] },
};

const report = (id: string, ts: number, over: Partial<LearnerReport> = {}): LearnerReport => ({
  id,
  ts,
  ref: { kind: 'item', id: 'a1/artikel:mc-1', revision: 2 },
  text: 'Die Lösung ist falsch.',
  ...over,
});

describe('snapshot v9 reports', () => {
  test('a v8 file parses with no reports, and cannot smuggle any past its version', () => {
    expect(parseProgressSnapshot(v8).reports).toEqual([]);
    expect(parseProgressSnapshot({ ...v8, reports: [report('r1', 1)] }).reports).toEqual([]);
  });

  test('a v9 file round-trips every field of a report of each kind', () => {
    const reports: LearnerReport[] = [
      report('r1', 1, { given: 'der Schmerzen', lang: 'ru', path: '/topics/a2/x' }),
      report('r2', 2, { ref: { kind: 'card', id: 'deck::Schmerz::de-x' } }),
      report('r3', 3, { ref: { kind: 'page', id: '/session' }, path: '/session' }),
    ];
    const snapshot = { ...v8, version: 9, reports };
    const parsed = parseProgressSnapshot(JSON.parse(JSON.stringify(snapshot)));
    expect(parsed).toEqual({ ...snapshot, version: 11, examRuns: [], discoveryRead: {} });
  });

  test('a v9 file without reports reads as none', () => {
    expect(parseProgressSnapshot({ ...v8, version: 9 }).reports).toEqual([]);
  });

  // The neighbours' policy: a malformed attempt or LiD answer rejects the whole snapshot.
  test('an invalid report rejects the snapshot, as an invalid attempt does', () => {
    const bad = (row: unknown) => () =>
      parseProgressSnapshot({ ...v8, version: 9, reports: [row] });
    expect(bad(report('r1', 1, { text: '' }))).toThrow();
    expect(bad(report('r1', 1, { text: '   ' }))).toThrow();
    expect(bad(report('r1', 1, { text: 'x'.repeat(2001) }))).toThrow();
    expect(bad({ ...report('r1', 1), ref: { kind: 'topic', id: 'x' } })).toThrow();
    expect(bad({ ...report('r1', 1), ref: { kind: 'item', id: '' } })).toThrow();
    expect(bad({ ...report('r1', 1), id: '' })).toThrow();
    expect(bad(report('r1', 1, { text: 'x'.repeat(2000) }))).not.toThrow();
  });
});

describe('mergeReports', () => {
  test('a union by id: no duplicates, ordered by time, the same in either direction', () => {
    const a = [report('b', 2), report('a', 1)];
    const b = [report('c', 3), report('a', 1, { text: 'a later copy never wins' })];
    const ab = mergeReports(a, b);
    expect(ab.map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(ab.find((r) => r.id === 'a')?.text).toBe('Die Lösung ist falsch.');
    expect(mergeReports(b, a).map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(mergeReports(ab, ab)).toEqual(ab);
  });

  test('two reports of one instant order by id', () => {
    expect(mergeReports([report('z', 5)], [report('m', 5)]).map((r) => r.id)).toEqual(['m', 'z']);
  });
});

describe('reportText', () => {
  test('trims, and refuses nothing and too much', () => {
    expect(reportText('  Fehler \n')).toBe('Fehler');
    expect(reportText(' \n ')).toBeNull();
    expect(reportText('x'.repeat(2001))).toBeNull();
  });
});

describe('the reports store key', () => {
  let db: Map<string, unknown>;
  let restore: (() => void) | undefined;

  beforeEach(() => {
    store.__resetWriteQueueForTests();
    localStorage.clear();
    localStorage.setItem('da:profiles', JSON.stringify([{ id: 'report-test', label: 'Test' }]));
    localStorage.setItem('da:profile', 'report-test');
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

  test('filing is idempotent by id and touches no other key', async () => {
    await store.fileReport(report('r1', 1));
    await store.fileReport(report('r1', 1));
    expect(db.get('reports')).toEqual([report('r1', 1)]);
    expect([...db.keys()]).toEqual(['reports']);
  });

  test('a merged snapshot unions its reports with the stored ones', async () => {
    db.set('reports', [report('r2', 2), report('r1', 1)]);
    await store.mergeSnapshot({ ...v8, version: 9, reports: [report('r3', 3), report('r1', 1)] });
    expect((db.get('reports') as LearnerReport[]).map((r) => r.id)).toEqual(['r1', 'r2', 'r3']);
    expect(db.get('attempts')).toEqual([]);
    expect(db.get('cards')).toEqual({});
  });
});
