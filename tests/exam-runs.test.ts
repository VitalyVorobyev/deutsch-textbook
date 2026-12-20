/**
 * Finished runs on the Prüfung pages (ADR 0028): snapshot v10, the merge by run identity, the
 * one-time move of the device-local history, an own set's round turned into a run, and the
 * mistakes a run lists. The islands are tests/goethe-exam-simulator.test.tsx and
 * tests/uebungs-saetze.test.tsx.
 *
 * The store is driven through `__setCommitBatchForTests` with an in-memory map, as
 * tests/reports.test.ts does, so nothing here opens an IndexedDB; the seam is restored after each
 * test because `bun test` runs every file in one process.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import * as store from '../src/lib/store';
import * as journal from '../src/lib/write-journal';
import { __resetProfileStateCacheForTests } from '../src/lib/profile';
import { parseProgressSnapshot } from '../src/lib/snapshot-schema';
import type { ExamRunRecord } from '../src/lib/exam-sim';
import {
  EXAM_RUNS_LIMIT,
  LEGACY_EXAM_HISTORY_IMPORTED,
  LEGACY_EXAM_HISTORY_KEY,
  goetheRun,
  goetheRunsOfLevel,
  importLegacyExamHistory,
  mergeExamRuns,
  ownRun,
  ownRunsOf,
  runMistakes,
  withSelfScore,
  type ExamRun,
  type GoetheExamRun,
  type OwnExamRun,
} from '../src/lib/exam-runs';

const v9 = {
  version: 9,
  exportedAt: '2026-12-12T18:00:00.000Z',
  attempts: [],
  cards: {},
  sessions: [],
  topics: {},
  feedback: {},
  lid: { cards: {}, answers: [], exams: [] },
  reports: [],
};

const record = (over: Partial<ExamRunRecord> = {}): ExamRunRecord => ({
  setId: 'a2-modellsatz',
  module: 'lesen',
  mode: 'pruefung',
  startedAt: '2026-12-01T09:00:00.000Z',
  finishedAt: '2026-12-01T09:50:00.000Z',
  raw: 15,
  rawMax: 20,
  scaled: 18.75,
  scaledMax: 25,
  answers: { 1: 'a', 2: null, 3: 'x' },
  ...over,
});

const official = (over: Partial<ExamRunRecord> = {}): GoetheExamRun =>
  goetheRun(record(over), { level: 'a2', title: 'Goethe-Zertifikat A2 · Modellsatz' });

const own = (setId: string, startedAt: number, over: Partial<OwnExamRun> = {}): OwnExamRun => ({
  kind: 'own',
  id: `own:${setId}@${startedAt}`,
  setId,
  startedAt,
  finishedAt: startedAt + 600_000,
  score: 18,
  scoreMax: 20,
  practice: 0,
  mistakes: [
    { itemId: 'teil1-halt', revision: 1, given: 'fährt nur in der Stadt Celle.', score: 0 },
    { itemId: 'teil3-mail', given: 'am Montag', score: 0 },
  ],
  ...over,
});

describe('snapshot v10 exam runs', () => {
  test('a v9 file migrates to v10 with no runs, and cannot smuggle any past its version', () => {
    const parsed = parseProgressSnapshot(v9);
    expect(parsed.version).toBe(12);
    expect(parsed.examRuns).toEqual([]);
    expect(parseProgressSnapshot({ ...v9, examRuns: [official()] }).examRuns).toEqual([]);
  });

  test('a v10 file round-trips both kinds of run, every field', () => {
    const examRuns: ExamRun[] = [
      withSelfScore(
        official({ module: 'schreiben', texts: { 2: 'Liebe Anna, …' }, selfScoreMax: 10 }),
        6.5,
        10,
        Date.parse('2026-12-01T10:00:00Z'),
      ),
      own('a2/pruefung-a2-2-lesen', Date.parse('2026-12-02T09:00:00Z'), { practice: 1 }),
    ];
    const snapshot = { ...v9, version: 10, examRuns };
    const parsed = parseProgressSnapshot(JSON.parse(JSON.stringify(snapshot)));
    expect(parsed).toEqual({
      ...JSON.parse(JSON.stringify(snapshot)),
      version: 12,
      discoveryRead: {},
    });
    expect(parseProgressSnapshot({ ...v9, version: 10 }).examRuns).toEqual([]);
  });

  // The neighbours' policy: an invalid row rejects the whole snapshot.
  test('an invalid run rejects the snapshot', () => {
    const bad = (row: unknown) => () =>
      parseProgressSnapshot({ ...v9, version: 10, examRuns: [row] });
    expect(bad({ ...official(), id: '' })).toThrow();
    expect(bad({ ...official(), module: 'muendlich' })).toThrow();
    expect(bad({ ...official(), kind: 'fremd' })).toThrow();
    expect(bad({ ...own('a2/x', 1), scoreMax: 1.5 })).toThrow();
    expect(bad({ ...own('a2/x', 1), mistakes: [{ itemId: '', given: 'x', score: 0 }] })).toThrow();
    expect(bad(own('a2/x', 1))).not.toThrow();
  });
});

describe('mergeExamRuns', () => {
  test('a union by id, ordered by finishing time, the same in either direction', () => {
    const a = [official(), own('a2/x', Date.parse('2026-12-03T09:00:00Z'))];
    const b = [
      official({
        module: 'hoeren',
        startedAt: '2026-12-02T09:00:00.000Z',
        finishedAt: '2026-12-02T09:40:00.000Z',
      }),
      official(),
    ];
    const ab = mergeExamRuns(a, b);
    expect(ab.map((run) => run.id)).toEqual([
      'goethe:a2-modellsatz:lesen:2026-12-01T09:00:00.000Z',
      'goethe:a2-modellsatz:hoeren:2026-12-02T09:00:00.000Z',
      `own:a2/x@${Date.parse('2026-12-03T09:00:00Z')}`,
    ]);
    expect(mergeExamRuns(b, a)).toEqual(ab);
    expect(mergeExamRuns(ab, ab)).toEqual(ab);
  });

  test("a run's later self-assessment wins over the copy without it, from either side", () => {
    const plain = official({ module: 'schreiben' });
    const assessed = withSelfScore(plain, 7, 10, 2_000);
    expect(mergeExamRuns([plain], [assessed])).toEqual([assessed]);
    expect(mergeExamRuns([assessed], [plain])).toEqual([assessed]);
    const reassessed = withSelfScore(plain, 8.5, 10, 3_000);
    expect(mergeExamRuns([reassessed], [assessed])).toEqual([reassessed]);
    expect(mergeExamRuns([assessed], [reassessed])).toEqual([reassessed]);
  });

  test('keeps the newest runs when the list passes its cap', () => {
    const many = Array.from({ length: EXAM_RUNS_LIMIT + 5 }, (_, i) => own('a2/x', i * 1000));
    const merged = mergeExamRuns(many.slice(0, 100), many.slice(100));
    expect(merged).toHaveLength(EXAM_RUNS_LIMIT);
    expect(merged[0]!.id).toBe('own:a2/x@5000');
    expect(merged.at(-1)!.id).toBe(`own:a2/x@${(EXAM_RUNS_LIMIT + 4) * 1000}`);
  });
});

describe('official runs', () => {
  test('the identity is set, module and start, so one run kept twice is one run', () => {
    expect(official().id).toBe(goetheRun(record()).id);
    expect(official({ module: 'hoeren' }).id).not.toBe(official().id);
  });

  test('a level page shows its own runs, and a run kept without a level everywhere', () => {
    const runs = [official(), goetheRun(record({ setId: 'b1-x' }), { level: 'b1', title: 'B1' })];
    const unplaced = goetheRun(record({ setId: 'gone', startedAt: '2026-11-01T09:00:00.000Z' }));
    expect(goetheRunsOfLevel([...runs, unplaced], 'a2').map((run) => run.setId)).toEqual([
      'a2-modellsatz',
      'gone',
    ]);
  });
});

describe('the one-time move of the device-local history', () => {
  const memory = () => {
    const map = new Map<string, string>();
    return {
      map,
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
    };
  };
  const facts = (setId: string) =>
    setId === 'a2-modellsatz'
      ? { level: 'a2', title: 'Goethe-Zertifikat A2 · Modellsatz' }
      : undefined;

  test('moves every readable row once, names its level, and marks the profile it went into', async () => {
    const storage = memory();
    storage.setItem(
      LEGACY_EXAM_HISTORY_KEY,
      JSON.stringify([record(), { setId: 'broken' }, 'nonsense', record({ setId: 'gone' })]),
    );
    const written: ExamRun[][] = [];
    const write = async (runs: ExamRun[]) => void written.push(runs);

    const moved = await importLegacyExamHistory(storage, 'vitaly', facts, write);
    expect(moved).toEqual([official(), goetheRun(record({ setId: 'gone' }))]);
    expect(written).toEqual([moved]);
    expect(storage.getItem(LEGACY_EXAM_HISTORY_IMPORTED)).toBe('vitaly');

    expect(await importLegacyExamHistory(storage, 'other', facts, write)).toEqual([]);
    expect(written).toHaveLength(1);
    expect(storage.getItem(LEGACY_EXAM_HISTORY_IMPORTED)).toBe('vitaly');
  });

  test('a write that fails leaves the marker unset, so the next visit tries again', async () => {
    const storage = memory();
    storage.setItem(LEGACY_EXAM_HISTORY_KEY, JSON.stringify([record()]));
    const failing = async () => {
      throw new DOMException('stalled', 'AbortError');
    };
    await expect(importLegacyExamHistory(storage, 'vitaly', facts, failing)).rejects.toThrow();
    expect(storage.getItem(LEGACY_EXAM_HISTORY_IMPORTED)).toBeNull();
  });

  test('imported twice into the same store, the runs are there once', () => {
    const once = mergeExamRuns([], [official()]);
    expect(mergeExamRuns(once, [official()])).toEqual(once);
  });

  test('no history and no storage are both nothing to move', async () => {
    const storage = memory();
    expect(await importLegacyExamHistory(storage, 'p', facts, async () => {})).toEqual([]);
    expect(storage.getItem(LEGACY_EXAM_HISTORY_IMPORTED)).toBe('p');
    expect(await importLegacyExamHistory(null, 'p', facts, async () => {})).toEqual([]);
  });
});

describe('an own set round becomes a run', () => {
  const T = Date.parse('2026-12-12T10:00:00Z');

  test('score over verified items, practice apart, every wrong item with what was given', () => {
    const run = ownRun(
      'a2/pruefung-a2-2-lesen',
      [
        {
          itemId: 'teil1-halt',
          revision: 2,
          correct: false,
          score: 0,
          given: 'Bücher kaufen.',
          ts: T,
        },
        { itemId: 'teil1-zuhause', correct: true, score: 1, given: 'bekommt …', ts: T + 60_000 },
        {
          itemId: 'form-x',
          correct: false,
          score: 0.6,
          given: 'name=Ana / datum=',
          ts: T + 90_000,
        },
        {
          itemId: 'schreiben-x',
          correct: true,
          score: 1,
          evidence: 'practice',
          given: 'Hallo',
          ts: T + 120_000,
        },
      ],
      T + 999_999,
    );
    expect(run).toEqual({
      kind: 'own',
      id: `own:a2/pruefung-a2-2-lesen@${T}`,
      setId: 'a2/pruefung-a2-2-lesen',
      startedAt: T,
      finishedAt: T + 120_000,
      score: 1.6,
      scoreMax: 3,
      practice: 1,
      mistakes: [
        { itemId: 'teil1-halt', revision: 2, given: 'Bücher kaufen.', score: 0 },
        { itemId: 'form-x', given: 'name=Ana / datum=', score: 0.6 },
      ],
    });
  });

  test('a round saved without times or answers still makes a run, stamped when it finished', () => {
    const run = ownRun('a1/pruefung-a1-lesen', [{ itemId: 'a', correct: false, score: 0 }], T);
    expect(run).toMatchObject({ id: `own:a1/pruefung-a1-lesen@${T}`, startedAt: T, finishedAt: T });
    expect(run.mistakes).toEqual([{ itemId: 'a', given: '', score: 0 }]);
  });

  test("a set's runs newest first", () => {
    const runs = [own('a2/x', 1), own('a2/y', 2), own('a2/x', 3)];
    expect(ownRunsOf(runs, 'a2/x').map((run) => run.startedAt)).toEqual([3, 1]);
  });
});

describe("a run's mistakes", () => {
  test("joined to today's items in set order, with a changed or vanished item said so", () => {
    const items = [{ id: 'teil1-halt', revision: 2 }, { id: 'teil3-mail' }];
    const run = own('a2/x', 1, {
      mistakes: [
        { itemId: 'teil1-halt', revision: 1, given: 'a', score: 0 },
        { itemId: 'teil3-mail', given: 'b', score: 0 },
        { itemId: 'teil4-weg', revision: 1, given: 'c', score: 0 },
      ],
    });
    expect(runMistakes(run, items)).toEqual([
      { mistake: run.mistakes[0]!, item: items[0], changed: true },
      { mistake: run.mistakes[1]!, item: items[1], changed: false },
      { mistake: run.mistakes[2]!, changed: false },
    ]);
  });
});

describe('the examRuns store key', () => {
  let db: Map<string, unknown>;
  let restore: (() => void) | undefined;

  beforeEach(() => {
    store.__resetWriteQueueForTests();
    localStorage.clear();
    localStorage.setItem('da:profiles', JSON.stringify([{ id: 'exam-test', label: 'Test' }]));
    localStorage.setItem('da:profile', 'exam-test');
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

  test('a journaled run lands once, touches no other key, and a replay changes nothing', async () => {
    const run = own('a2/pruefung-a2-2-lesen', 1_000);
    await journal.logExamRunDurably(run);
    expect(journal.journalPending()).toEqual([]);
    expect(db.get('examRuns')).toEqual([run]);
    expect([...db.keys()]).toEqual(['examRuns']);
    expect(journal.hasSeenData('exam-runs')).toBe(true);

    const landed = db.get('examRuns');
    journal.journalAppend({ kind: 'exam-run', run });
    await journal.replayJournal();
    expect(db.get('examRuns')).toEqual(landed);
  });

  test('a self-assessment is its own journal entry and replaces the run it patches', async () => {
    const plain = official({ module: 'schreiben' });
    const assessed = withSelfScore(plain, 5, 10, 4_000);
    expect(journal.journalOpKey({ kind: 'exam-run', run: plain })).not.toBe(
      journal.journalOpKey({ kind: 'exam-run', run: assessed }),
    );
    await journal.logExamRunDurably(plain);
    await journal.logExamRunDurably(assessed);
    expect(db.get('examRuns')).toEqual([assessed]);
  });

  test('a merged snapshot unions its runs with the stored ones', async () => {
    const mine = own('a2/x', 1_000);
    const theirs = withSelfScore(official({ module: 'schreiben' }), 9, 10, 5_000);
    db.set('examRuns', [mine, official({ module: 'schreiben' })]);
    await store.mergeSnapshot({ ...v9, version: 10, examRuns: [theirs, mine] });
    expect(db.get('examRuns')).toEqual(mergeExamRuns([mine], [theirs]));
    expect((db.get('examRuns') as ExamRun[]).filter((run) => run.kind === 'goethe')).toEqual([
      theirs,
    ]);
    expect(db.get('attempts')).toEqual([]);
    expect(db.get('cards')).toEqual({});
  });
});
