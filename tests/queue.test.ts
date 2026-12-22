/**
 * The shared queue (ADR 0014), on a temporary tree: every fixture states the files and topics its
 * assertion depends on, and nothing here reads or writes the live queue.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ContentGraph } from '@da/content/graph';
import {
  QUEUE_FILE,
  addNote,
  closeEntry,
  fileEntry,
  fileReports,
  firstTurn,
  loadQueue,
  ownerQueueAction,
  queueProblems,
  quoteLocation,
  reportTarget,
  unfiledReportNotice,
  unfiledReports,
  type AppReport,
} from '@da/content/queue';

let ROOT: string;
const SET = 'content/exercises/a1/t-praxis.yaml';
const GRAPH = { topics: new Map([['t', {}]]) } as unknown as ContentGraph;

beforeAll(() => {
  ROOT = mkdtempSync(join(tmpdir(), 'da-queue-'));
  mkdirSync(join(ROOT, 'content/exercises/a1'), { recursive: true });
  mkdirSync(join(ROOT, 'data'), { recursive: true });
  writeFileSync(join(ROOT, SET), 'items:\n  - id: i1\n  - id: i2\n');
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));
const reset = () => rmSync(join(ROOT, QUEUE_FILE), { force: true });
/** The local calendar day of a timestamp, as a filed report's note writes it. */
const localDay = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

describe('the shared queue', () => {
  test("who acts first: the owner's entries and Claude's findings wait for Claude", () => {
    expect(firstTurn('owner', 'question')).toBe('claude');
    expect(firstTurn('claude', 'finding')).toBe('claude');
    expect(firstTurn('claude', 'question')).toBe('owner');
    expect(firstTurn('claude', 'request')).toBe('owner');
  });

  test('a thread passes the turn back and forth, and closing deletes it', () => {
    reset();
    const filed = ownerQueueAction(ROOT, GRAPH, {
      action: 'file',
      type: 'question',
      target: { file: SET, item: 'i2' },
      text: 'Eindeutig?',
    });
    expect(filed).toMatchObject({ ok: true, entry: { id: 'q-0001', waiting: 'claude' } });
    expect(addNote(ROOT, { id: 'q-0001', from: 'claude', text: 'Ja.' })).toMatchObject({
      entry: { waiting: 'owner' },
    });
    ownerQueueAction(ROOT, GRAPH, { action: 'reply', id: 'q-0001', text: 'Warum?' });
    const entry = loadQueue(ROOT).entries[0]!;
    expect(entry.waiting).toBe('claude');
    expect(entry.thread.map((note) => note.from)).toEqual(['owner', 'claude', 'owner']);
    expect(closeEntry(ROOT, 'q-0001').ok).toBe(true);
    expect(loadQueue(ROOT).entries).toEqual([]);
  });

  test('ids grow from the highest one, and the file is written in id order', () => {
    reset();
    for (const text of ['a', 'b', 'c'])
      fileEntry(ROOT, { type: 'finding', target: { topic: 't' }, from: 'claude', text }, GRAPH);
    closeEntry(ROOT, 'q-0002');
    const next = fileEntry(ROOT, {
      type: 'finding',
      target: { topic: 't' },
      from: 'claude',
      text: 'd',
    });
    expect(next).toMatchObject({ entry: { id: 'q-0004' } });
    const text = readFileSync(join(ROOT, QUEUE_FILE), 'utf8');
    expect(text.indexOf('- id: q-0001')).toBeLessThan(text.indexOf('- id: q-0003'));
    expect(text.indexOf('- id: q-0003')).toBeLessThan(text.indexOf('- id: q-0004'));
  });

  test('closing the newest entry does not free its id', () => {
    reset();
    const file = (text: string) =>
      fileEntry(ROOT, { type: 'finding', target: { topic: 't' }, from: 'claude', text }, GRAPH);
    file('a');
    file('b');
    closeEntry(ROOT, 'q-0002');
    expect(file('c')).toMatchObject({ entry: { id: 'q-0003' } });
  });

  test('a target must name something that exists', () => {
    reset();
    const refused = (target: Parameters<typeof fileEntry>[1]['target']) =>
      fileEntry(ROOT, { type: 'finding', target, from: 'owner', text: 'x' }, GRAPH);
    expect(refused({ topic: 'nope' })).toMatchObject({ ok: false, error: 'no topic "nope"' });
    expect(refused({ kind: 'roman' })).toMatchObject({ ok: false });
    expect(refused({ file: 'content/missing.yaml' })).toMatchObject({ ok: false });
    expect(refused({ file: SET, item: 'i9' })).toMatchObject({ ok: false });
    expect(refused({ topic: 't', kind: 'praxis' })).toMatchObject({ ok: false });
    expect(refused({ kind: 'praxis' })).toMatchObject({ ok: true });
  });

  test('the validator reports a target that has gone and a duplicated id', () => {
    reset();
    writeFileSync(
      join(ROOT, QUEUE_FILE),
      [
        'version: 1',
        'entries:',
        ...['q-0001', 'q-0001'].flatMap((id) => [
          `  - id: ${id}`,
          '    type: finding',
          '    target: { file: content/exercises/a1/gone.yaml }',
          '    waiting: claude',
          '    thread: [{ from: claude, at: 2026-11-01, text: x }]',
        ]),
      ].join('\n'),
    );
    const problems = queueProblems(ROOT, GRAPH);
    expect(problems.some((p) => p.includes('two entries with id q-0001'))).toBe(true);
    expect(problems.some((p) => p.includes('gone.yaml does not exist'))).toBe(true);
  });

  test('an empty text is refused', () => {
    reset();
    expect(
      ownerQueueAction(ROOT, GRAPH, {
        action: 'file',
        type: 'request',
        target: { topic: 't' },
        text: '  ',
      }),
    ).toMatchObject({ ok: false });
  });
});

describe('an item filed in a set it has since moved out of (ADR 0019)', () => {
  test('is read where it lives now, and only when a locator says so', () => {
    reset();
    writeFileSync(join(ROOT, 'content/exercises/a1/t-aufgabe.yaml'), 'items:\n  - id: moved\n');
    writeFileSync(
      join(ROOT, QUEUE_FILE),
      [
        'version: 1',
        'entries:',
        '  - id: q-0001',
        '    type: finding',
        `    target: { file: ${SET}, item: moved }`,
        '    waiting: claude',
        '    thread: [{ from: owner, at: 2026-11-07, text: x }]',
      ].join('\n'),
    );
    const moves: Record<string, string> = { 'a1/t-praxis::moved': 'a1/t-aufgabe' };
    const locate = (setId: string, itemId: string) => moves[`${setId}::${itemId}`] ?? setId;
    expect(queueProblems(ROOT, GRAPH)).toEqual([
      `${QUEUE_FILE}: q-0001 — ${SET} has no item "moved"`,
    ]);
    expect(queueProblems(ROOT, GRAPH, locate)).toEqual([]);
    // a locator pointing at a set that does not hold the item resolves nothing
    expect(queueProblems(ROOT, GRAPH, () => 'a1/t-praxis')).toHaveLength(1);
  });
});

describe('reports from the learner app (ADR 0027)', () => {
  const READING = 'content/reading/a1/t-text.yaml';
  const VOCAB = 'content/vocab/t-deck.yaml';
  const DISCOVERY = 'content/discovery/a1/t-stueck.mdx';
  beforeAll(() => {
    mkdirSync(join(ROOT, 'content/reading/a1'), { recursive: true });
    mkdirSync(join(ROOT, 'content/vocab'), { recursive: true });
    mkdirSync(join(ROOT, 'content/discovery/a1'), { recursive: true });
    writeFileSync(join(ROOT, READING), 'questions:\n  - id: q1\n');
    writeFileSync(join(ROOT, VOCAB), 'id: t-deck\n');
    writeFileSync(join(ROOT, DISCOVERY), '---\n---\n');
  });

  const report = (id: string, ts: number, ref: AppReport['ref'], path = '/'): AppReport => ({
    id,
    ts,
    ref,
    text: `Bericht ${id}`,
    path,
  });
  const target = (r: AppReport, locate?: (setId: string, itemId: string) => string) =>
    reportTarget(ROOT, GRAPH, r, locate);

  test('each kind of reference maps to the queue target that names it most closely', () => {
    expect(target(report('a', 1, { kind: 'item', id: 'a1/t-praxis:i2', revision: 3 }))).toEqual({
      file: SET,
      item: 'i2',
    });
    expect(target(report('b', 1, { kind: 'item', id: 'reading:a1/t-text:q1' }))).toEqual({
      file: READING,
      item: 'q1',
    });
    expect(target(report('c', 1, { kind: 'card', id: 't-deck::Wort::de-x' }))).toEqual({
      file: VOCAB,
    });
    expect(target(report('d', 1, { kind: 'page', id: '/topics/a1/t' }))).toEqual({ topic: 't' });
    expect(target(report('e', 1, { kind: 'page', id: '/vocab/t-deck' }))).toEqual({ file: VOCAB });
    expect(target(report('f', 1, { kind: 'page', id: '/entdecken/a1/t-stueck/' }))).toEqual({
      file: DISCOVERY,
    });
    expect(target(report('g', 1, { kind: 'page', id: '/session' }))).toEqual({ page: '/session' });
  });

  test('an item that moved is filed where it lives now; one the corpus lost falls back to its page', () => {
    writeFileSync(join(ROOT, 'content/exercises/a1/t-aufgabe.yaml'), 'items:\n  - id: moved\n');
    const moved = report('m', 1, { kind: 'item', id: 'a1/t-praxis:moved' }, '/topics/a1/t');
    expect(target(moved, () => 'a1/t-aufgabe')).toEqual({
      file: 'content/exercises/a1/t-aufgabe.yaml',
      item: 'moved',
    });
    expect(target(moved)).toEqual({ topic: 't' });
    expect(
      target(report('n', 1, { kind: 'card', id: 'gone::Wort::de-x' }, '/ueben/wortschatz')),
    ).toEqual({ page: '/ueben/wortschatz' });
  });

  test('filing is once per report: a second run and a closed entry file nothing again', () => {
    reset();
    const reports = [
      report('r2', 2, { kind: 'card', id: 't-deck::Wort::de-x' }),
      {
        ...report('r1', 1, { kind: 'item', id: 'a1/t-praxis:i1', revision: 2 }),
        given: 'der Schmerzen',
      },
    ];
    const filed = fileReports(ROOT, reports, GRAPH);
    expect(filed.map((e) => [e.id, e.report, e.type, e.waiting])).toEqual([
      ['q-0001', 'r1', 'finding', 'claude'],
      ['q-0002', 'r2', 'finding', 'claude'],
    ]);
    const note = filed[0]!.thread[0]!;
    expect(note.from).toBe('owner');
    expect(
      note.text.startsWith('Bericht r1\n\n[app report · item a1/t-praxis:i1 (revision 2)'),
    ).toBe(true);
    expect(note.text).toContain('given: der Schmerzen');
    expect(loadQueue(ROOT).reports_filed).toEqual(['r1', 'r2']);
    expect(queueProblems(ROOT, GRAPH)).toEqual([]);

    expect(fileReports(ROOT, reports, GRAPH)).toEqual([]);
    expect(closeEntry(ROOT, 'q-0001').ok).toBe(true);
    expect(loadQueue(ROOT).reports_filed).toEqual(['r1', 'r2']);
    expect(unfiledReports(ROOT, reports)).toEqual([]);
    expect(fileReports(ROOT, reports, GRAPH)).toEqual([]);
    expect(loadQueue(ROOT).entries.map((e) => e.id)).toEqual(['q-0002']);

    // an entry filed by hand afterwards keeps the ledger, and a new report gets the next id
    fileEntry(ROOT, { type: 'question', target: { topic: 't' }, from: 'owner', text: 'x' }, GRAPH);
    expect(loadQueue(ROOT).reports_filed).toEqual(['r1', 'r2']);
    const next = fileReports(ROOT, [report('r3', 3, { kind: 'page', id: '/session' })], GRAPH);
    expect(next.map((e) => [e.id, e.target])).toEqual([['q-0004', { page: '/session' }]]);
  });

  test('a quoted report names the source line of its quote, its section, and remark', () => {
    reset();
    const ARTICLE = 'content/topics/a2/k.mdx';
    mkdirSync(join(ROOT, 'content/topics/a2'), { recursive: true });
    writeFileSync(
      join(ROOT, ARTICLE),
      [
        '### Ein paar, wenige oder wenig',
        '',
        '<Ru>',
        'Существительное сначала определяет возможную ветку. Счётные предметы стоят во',
        'множественном числе с *ein paar* или *wenige*.',
        '</Ru>',
        '',
        '| Gemeint ist … | Form |',
        '| eine kleine Menge | **wenig** + Singular |',
      ].join('\n'),
    );
    const graph = {
      topics: new Map([['k', { article: ARTICLE }]]),
    } as unknown as ContentGraph;
    const at = (quote: string) => quoteLocation(ROOT, graph, { topic: 'k' }, quote);
    // a quote across a line break, through emphasis, and in a table cell
    expect(at('стоят во множественном числе с ein paar или wenige')).toBe(`${ARTICLE}:4`);
    expect(at('eine kleine Menge wenig + Singular')).toBe(`${ARTICLE}:9`);
    expect(at('Ein paar, wenige oder wenig')).toBe(`${ARTICLE}:1`);
    expect(at('Ein Satz, den es nicht gibt')).toBeUndefined();
    expect(quoteLocation(ROOT, graph, { page: '/session' }, 'Ein paar')).toBeUndefined();

    const [entry] = fileReports(
      ROOT,
      [
        {
          ...report('q1', 1, { kind: 'page', id: '/topics/a2/k' }, '/topics/a2/k'),
          category: 'remark',
          quote: 'Существительное сначала определяет возможную ветку.',
          section: 'Ein paar, wenige oder wenig',
          lang: 'ru',
        },
      ],
      graph,
    );
    expect(entry!.target).toEqual({ topic: 'k' });
    expect(entry!.thread[0]!.text).toBe(
      [
        'Bericht q1',
        '> Существительное сначала определяет возможную ветку.\n' +
          `(section: Ein paar, wenige oder wenig · ${ARTICLE}:4)`,
        `[app report · remark · page /topics/a2/k · lang ru · ${localDay(1)}]`,
      ].join('\n\n'),
    );
  });

  test('the validator reports an entry whose report id is missing from the ledger', () => {
    reset();
    fileReports(ROOT, [report('r1', 1, { kind: 'page', id: '/session' })], GRAPH);
    const text = readFileSync(join(ROOT, QUEUE_FILE), 'utf8');
    writeFileSync(join(ROOT, QUEUE_FILE), text.replace(/reports_filed:[\s\S]*$/, ''));
    expect(queueProblems(ROOT, GRAPH)).toEqual([
      `${QUEUE_FILE}: q-0001 — report r1 is not in reports_filed`,
    ]);
  });

  test('the session-start notice is silent without progress/, and counts unfiled reports per profile', () => {
    reset();
    const read = () => [report('r1', 1, { kind: 'page', id: '/session' })];
    expect(unfiledReportNotice(ROOT, read)).toEqual([]);
    mkdirSync(join(ROOT, 'progress/learner'), { recursive: true });
    mkdirSync(join(ROOT, 'progress/empty'), { recursive: true });
    writeFileSync(join(ROOT, 'progress/learner/2026-12-10.json'), '{}');
    try {
      expect(unfiledReportNotice(ROOT, read)).toEqual([
        '1 report from the app is not filed — run `bun run queue --reports --profile learner`.',
      ]);
      expect(
        unfiledReportNotice(ROOT, () => {
          throw new Error('unreadable');
        }),
      ).toEqual([]);
      fileReports(ROOT, read(), GRAPH);
      expect(unfiledReportNotice(ROOT, read)).toEqual([]);
    } finally {
      rmSync(join(ROOT, 'progress'), { recursive: true, force: true });
    }
  });
});
