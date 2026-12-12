/**
 * The own exam-format sets on a level page (ADR 0028): a module finished in one round becomes a
 * run, its history sits under the module, and a past run opens on its mistakes — the question,
 * the learner's answer, the right one, the explanation and the text it was about. A module left
 * half done is no run.
 *
 * Only the attempt logger, the run writer and the run read are stubbed, over in-memory lists;
 * `mock.module` is process-global in bun, so each delegates back to the real implementation in
 * afterAll (the pattern of tests/lid-question.test.tsx).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentType } from 'react';
import type { ExerciseSet as ExerciseSetData, VisualDocument } from '@da/schema';
import type { Uebungssatz } from '../src/lib/exam-practice';
import { mergeExamRuns, type ExamRun, type OwnExamRun } from '../src/lib/exam-runs';
import * as store from '../src/lib/store';
import * as journal from '../src/lib/write-journal';

// Captured BEFORE mock.module patches the registry: the namespaces are live-bound.
const real = {
  getExamRuns: store.getExamRuns,
  logExamRunDurably: journal.logExamRunDurably,
  logAttemptDurably: journal.logAttemptDurably,
};
let kept: ExamRun[] = [];
const getExamRuns = mock(() => Promise.resolve(kept));
const logExamRunDurably = mock((run: ExamRun) => {
  kept = mergeExamRuns(kept, [run]);
  return Promise.resolve();
});
const logAttemptDurably = mock(() => Promise.resolve());
mock.module('../src/lib/store', () => ({ ...store, getExamRuns }));
mock.module('../src/lib/write-journal', () => ({
  ...journal,
  logExamRunDurably,
  logAttemptDurably,
}));

let UebungsSaetze: ComponentType<{
  saetze: Uebungssatz<ExerciseSetData>[];
  documents: Record<string, VisualDocument>;
}>;
beforeAll(async () => {
  ({ default: UebungsSaetze } = await import('../src/components/pruefung/UebungsSaetze'));
});

afterAll(() => {
  getExamRuns.mockImplementation(real.getExamRuns as never);
  logExamRunDurably.mockImplementation(real.logExamRunDurably as never);
  logAttemptDurably.mockImplementation(real.logAttemptDurably as never);
});

const SET_ID = 'a2/pruefung-a2-9-lesen';
const ANKER = 'uebung-pruefung-a2-9-lesen';

const DOCUMENT: VisualDocument = {
  level: 'a2',
  title_de: 'Der Bücherbus',
  genre: 'article',
  sourceClass: 'simulated',
  asset: '/documents/test.svg',
  description: { en: 'A newspaper article', ru: 'Газетная статья' },
  transcript: ['Der Bücherbus kommt jede Woche.'],
};

/** Two Teile, three items; the first two on one article. Invented, like every fixture here. */
const SET = {
  role: 'exam-practice',
  title: { en: 'Practice set 9 — Reading', ru: 'Комплект 9 — чтение' },
  items: [
    {
      id: 'teil1-halt',
      type: 'mc',
      revision: 1,
      stimulus: 'a2/test-zeitung',
      prompt: 'Der Bücherbus …',
      options: ['fährt nur in der Stadt.', 'kommt jede Woche.'],
      correct: 1,
      explain: { en: 'Jede Woche, not only in town.', ru: 'Каждую неделю.' },
    },
    {
      id: 'teil1-ausweis',
      type: 'mc',
      stimulus: 'a2/test-zeitung',
      prompt: 'Man braucht …',
      options: ['einen Ausweis.', 'viel Geld.'],
      correct: 0,
      explain: { en: 'Only an Ausweis.', ru: 'Только Ausweis.' },
    },
    {
      id: 'teil2-raum',
      type: 'mc',
      prompt: 'Der Kurs ist …',
      options: ['im Raum 3.', 'im Raum 5.'],
      correct: 0,
      explain: { en: 'Raum 3, second floor.', ru: 'Raum 3, второй этаж.' },
    },
  ],
} as unknown as ExerciseSetData;

const SAETZE: Uebungssatz<ExerciseSetData>[] = [
  { nummer: 9, module: [{ modul: 'lesen', setId: SET_ID, set: SET }] },
];

const mount = () =>
  render(<UebungsSaetze saetze={SAETZE} documents={{ 'a2/test-zeitung': DOCUMENT }} />);

/** Go to a fragment the way a link does. */
const go = async (hash: string) => {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
};

function answer(option: string, next = true) {
  fireEvent.click(screen.getByRole('button', { name: option }));
  if (next) fireEvent.click(screen.getByRole('button', { name: /Weiter|Next|Results/ }));
}

beforeEach(() => {
  kept = [];
  localStorage.clear();
  localStorage.setItem('da:profiles', JSON.stringify([{ id: 'uebung-test', label: 'Test' }]));
  localStorage.setItem('da:profile', 'uebung-test');
  window.location.hash = '';
  // jsdom-style environments have no scrollIntoView; the module view calls it on open.
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  logExamRunDurably.mockClear();
  logAttemptDurably.mockClear();
  localStorage.clear();
  window.location.hash = '';
});

describe('an own module becomes a run', () => {
  test('finished in one round, it is kept once with what was given on each wrong item', async () => {
    window.location.hash = `#${ANKER}`;
    mount();
    answer('fährt nur in der Stadt.'); // wrong
    answer('einen Ausweis.'); // right
    answer('im Raum 5.', false); // wrong, the last answer of the round

    await waitFor(() => expect(logExamRunDurably).toHaveBeenCalledTimes(1));
    const run = logExamRunDurably.mock.calls[0]![0] as OwnExamRun;
    expect(run).toMatchObject({ kind: 'own', setId: SET_ID, score: 1, scoreMax: 3, practice: 0 });
    expect(run.mistakes).toEqual([
      { itemId: 'teil1-halt', revision: 1, given: 'fährt nur in der Stadt.', score: 0 },
      { itemId: 'teil2-raum', given: 'im Raum 5.', score: 0 },
    ]);
    // the answers themselves were logged as attempts, three of them, and nothing else
    expect(logAttemptDurably).toHaveBeenCalledTimes(3);

    // The history under the module names it, and the run opens on its mistakes.
    fireEvent.click(screen.getByRole('button', { name: /Results/ }));
    const link = await screen.findByRole('link', { name: /1\/3.*2 Fehler ansehen/ });
    expect(link.getAttribute('href')).toBe(`#${ANKER}/${run.startedAt}`);
  });

  test('a module left half done is no run', async () => {
    window.location.hash = `#${ANKER}`;
    mount();
    answer('kommt jede Woche.');
    answer('einen Ausweis.');
    await act(async () => {});
    expect(logExamRunDurably).not.toHaveBeenCalled();
  });
});

describe('a past run', () => {
  const T = Date.parse('2026-12-10T09:00:00Z');
  const past: OwnExamRun = {
    kind: 'own',
    id: `own:${SET_ID}@${T}`,
    setId: SET_ID,
    startedAt: T,
    finishedAt: T + 600_000,
    score: 1,
    scoreMax: 3,
    practice: 0,
    mistakes: [
      { itemId: 'teil1-halt', revision: 1, given: 'fährt nur in der Stadt.', score: 0 },
      { itemId: 'teil1-ausweis', given: 'viel Geld.', score: 0 },
    ],
  };

  test('the module card names its score and day', async () => {
    kept = [past];
    mount();
    expect(await screen.findByText('1/3')).toBeTruthy();
    expect(screen.getByText('10.12.2026')).toBeTruthy();
  });

  test('opens on each mistake: question, the answer given, the right one, the explanation and the text', async () => {
    kept = [past];
    mount();
    await go(`${ANKER}/${T}`);

    expect(await screen.findByText('Durchgang vom 10.12.2026')).toBeTruthy();
    expect(screen.getByText('Teil 1')).toBeTruthy();
    expect(screen.getByText('Der Bücherbus …')).toBeTruthy();
    expect(screen.getByText('fährt nur in der Stadt.')).toBeTruthy();
    expect(screen.getByText('kommt jede Woche.')).toBeTruthy();
    expect(screen.getByText('Jede Woche, not only in town.')).toBeTruthy();
    expect(screen.getByText('viel Geld.')).toBeTruthy();
    expect(screen.getByText('einen Ausweis.')).toBeTruthy();
    // both mistakes are on one article: one control opens it, and only on request
    expect(screen.getAllByRole('button', { name: 'Text ansehen' })).toHaveLength(1);
    expect(screen.queryByText('Der Bücherbus')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Text ansehen' }));
    expect(screen.getByText('Der Bücherbus')).toBeTruthy();
    // the item it got right is not listed
    expect(screen.queryByText('Der Kurs ist …')).toBeNull();
  });

  test('a run this device does not have says so', async () => {
    mount();
    await go(`${ANKER}/123`);
    expect(await screen.findByText('Diesen Durchgang gibt es hier nicht.')).toBeTruthy();
  });
});

describe('a stalled history read', () => {
  test('an empty history on a profile that has kept runs is an error to retry, never "no runs"', async () => {
    localStorage.setItem('da:seen-data:exam-runs:uebung-test', '1');
    mount();
    expect(await screen.findByText(/Fortschritt nicht geladen/)).toBeTruthy();
    kept = [
      {
        kind: 'own',
        id: `own:${SET_ID}@5`,
        setId: SET_ID,
        startedAt: 5,
        finishedAt: 6,
        score: 2,
        scoreMax: 3,
        practice: 0,
        mistakes: [],
      },
    ];
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(await screen.findByText('2/3')).toBeTruthy();
    expect(screen.queryByText(/Fortschritt nicht geladen/)).toBeNull();
  });
});
