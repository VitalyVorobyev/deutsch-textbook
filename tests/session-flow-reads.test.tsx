/**
 * The daily session's first screen stands on two reads (what is done and due today, and the card
 * plan), and its last on a third. A read that fails must end in the error state, and one press of
 * its button must rerun every read that failed: a retry that reruns only some of them leaves the
 * page loading until a reload.
 *
 * The store reads are mocked process-wide (`mock.module`), so `afterAll` hands the real
 * implementations back; `withReadRetry` is the real one (see curriculum-path-loading.test.tsx).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { ComponentProps, ComponentType } from 'react';
import type SessionFlowComponent from '../src/components/session/SessionFlow';
import type { TrainingSet } from '../src/lib/training';
import type { TopicNode } from '../src/lib/mastery';
import { resetStartupSync } from '../src/lib/sync-status';
import * as store from '../src/lib/store';

const real = {
  getAttempts: store.getAttempts,
  getCardStates: store.getCardStates,
  getTopicsState: store.getTopicsState,
  getLearningGoal: store.getLearningGoal,
  sessionDoneToday: store.sessionDoneToday,
};

const getAttempts = mock(real.getAttempts);
const getCardStates = mock(real.getCardStates);
const getTopicsState = mock(real.getTopicsState);
const getLearningGoal = mock(real.getLearningGoal);
const sessionDoneToday = mock(real.sessionDoneToday);

mock.module('../src/lib/store', () => ({
  ...store,
  getAttempts,
  getCardStates,
  getTopicsState,
  getLearningGoal,
  sessionDoneToday,
}));

afterAll(() => {
  getAttempts.mockImplementation(real.getAttempts);
  getCardStates.mockImplementation(real.getCardStates);
  getTopicsState.mockImplementation(real.getTopicsState);
  getLearningGoal.mockImplementation(real.getLearningGoal);
  sessionDoneToday.mockImplementation(real.sessionDoneToday);
});

let SessionFlow: ComponentType<ComponentProps<typeof SessionFlowComponent>>;

beforeAll(async () => {
  ({ default: SessionFlow } = await import('../src/components/session/SessionFlow'));
});

const attempt = {
  setId: 'a1/s',
  itemId: 'i',
  itemType: 'mc',
  correct: true,
  given: 'x',
  ts: 1,
} as store.Attempt;

beforeEach(() => {
  resetStartupSync();
  localStorage.clear();
  localStorage.setItem('da:profiles', JSON.stringify([{ id: 'test', label: 'Test' }]));
  localStorage.setItem('da:profile', 'test');
  getAttempts.mockReset().mockImplementation(() => Promise.resolve([attempt]));
  getCardStates.mockReset().mockImplementation(() => Promise.resolve({}));
  getTopicsState.mockReset().mockImplementation(() => Promise.resolve({}));
  getLearningGoal.mockReset().mockImplementation(() => Promise.resolve(undefined));
  sessionDoneToday.mockReset().mockImplementation(() => Promise.resolve(false));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const node = {
  id: 't',
  path: '/topics/a1/t',
  level: 'A1',
  kind: 'topic',
  title_de: 'Testthema',
  title_en: 'Test topic',
  title_ru: 'Тестовая тема',
  prerequisites: [],
  exerciseSets: ['a1/s'],
  vocabIds: [],
  readingIds: [],
} as unknown as TopicNode;

// Module-level, because a page's props are stable: a fresh array per render re-runs every read.
const props = {
  cards: [],
  sets: [] as TrainingSet[],
  spine: ['t'],
  nodes: [node],
  deckLevels: {},
  doors: [],
};

const dead = () => Promise.reject(new Error('NotFoundError'));
const retry = async () => {
  const button = await screen.findByRole('button', { name: 'Erneut versuchen' });
  act(() => button.click());
};
const started = () => screen.findByText(/Keine Karten fällig/);

describe('SessionFlow when a first read fails', () => {
  test('one retry reruns every read that failed, and the session opens', async () => {
    getAttempts.mockImplementation(dead);
    render(<SessionFlow {...props} />);

    await screen.findByRole('alert');
    getAttempts.mockImplementation(() => Promise.resolve([attempt]));
    await retry();

    expect(await started()).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('a failure on one read is not cleared by another read landing', async () => {
    // Only the first attempt-log read fails; the card plan's own read of it succeeds.
    getAttempts.mockImplementationOnce(dead);
    render(<SessionFlow {...props} />);

    await retry();
    expect(await started()).toBeTruthy();
  });

  test('a failed read of the session log is an error with a way back', async () => {
    sessionDoneToday.mockImplementation(dead);
    render(<SessionFlow {...props} />);

    await screen.findByRole('alert');
    sessionDoneToday.mockImplementation(() => Promise.resolve(true));
    await retry();

    expect(await screen.findByText('Heute schon erledigt')).toBeTruthy();
  });

  test('a stalled read of the session log is tried again on a timer', async () => {
    sessionDoneToday.mockImplementationOnce(() => new Promise<boolean>(() => {}));
    render(<SessionFlow {...props} />);

    expect(await screen.findByText(/Keine Karten fällig/, {}, { timeout: 5000 })).toBeTruthy();
  }, 10_000);

  test('an empty log for a profile that has answered before is a failure, not a fresh start', async () => {
    localStorage.setItem('da:seen-data:attempts:test', '1');
    getAttempts.mockImplementation(() => Promise.resolve([]));
    render(<SessionFlow {...props} />);

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText(/Keine Karten fällig/)).toBeNull();
  });
});

describe('SessionFlow when the last step cannot read the log', () => {
  test('the retry reruns that read, and the check missed today is listed', async () => {
    const probes = [
      {
        setId: 'a1/probe-t',
        topicId: 't',
        title_de: 'Testthema',
        level: 'A1',
        role: 'probe',
        items: [{ id: 'variant-a', type: 'mc', outcomes: [] }],
      },
    ] as unknown as TrainingSet[];
    const missed = { ...attempt, setId: 'a1/probe-t', itemId: 'variant-a', correct: false };
    missed.ts = Date.now();
    localStorage.setItem(
      'da:resume:test:session',
      JSON.stringify({
        date: store.localDateString(),
        state: { step: 2, reviewedCount: 4, probesDone: true },
      }),
    );
    render(<SessionFlow {...props} sets={probes} />);
    const skip = await screen.findByRole('button', { name: 'Überspringen →' });

    getAttempts.mockImplementation(dead);
    act(() => skip.click());
    await screen.findByRole('alert');
    getAttempts.mockImplementation(() => Promise.resolve([missed]));
    await retry();

    expect(await screen.findByText('Abstandsproben von heute')).toBeTruthy();
    expect(screen.getByText('Session summary')).toBeTruthy();
    // The session's first reads had landed and are not run over again.
    expect(sessionDoneToday).toHaveBeenCalledTimes(1);
  });
});
