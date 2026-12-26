/**
 * Heute's "Suggested next topic" honours the learning goal, the same answer Themen marks
 * "aktuell" (`nextTopicFor`). The fixture states every field the assertion depends on: a spine
 * whose first topic is NOT on the goal's route, so a goal-blind card ('Basis') and a goal-aware
 * one ('Grammatik') render different titles.
 *
 * The four store reads are mocked process-wide (`mock.module`), so `afterAll` hands the real
 * implementations back — see curriculum-path-loading.test.tsx for why that matters.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import { cleanup, render, screen } from '@testing-library/react';
import type { ComponentType } from 'react';
import type { TopicNode } from '../src/lib/mastery';
import * as store from '../src/lib/store';

const real = {
  getAttempts: store.getAttempts,
  getCardStates: store.getCardStates,
  getTopicsState: store.getTopicsState,
  getLearningGoal: store.getLearningGoal,
};

const getAttempts = mock(() => Promise.resolve([] as store.Attempt[]));
const getCardStates = mock(() => Promise.resolve({} as store.CardStates));
const getTopicsState = mock(() => Promise.resolve({} as store.TopicsState));
const getLearningGoal = mock(() => Promise.resolve(undefined as store.LearningGoal | undefined));

mock.module('../src/lib/store', () => ({
  ...store,
  getAttempts,
  getCardStates,
  getTopicsState,
  getLearningGoal,
}));

afterAll(() => {
  getAttempts.mockImplementation(real.getAttempts as never);
  getCardStates.mockImplementation(real.getCardStates as never);
  getTopicsState.mockImplementation(real.getTopicsState as never);
  getLearningGoal.mockImplementation(real.getLearningGoal as never);
});

let NextTopic: ComponentType<{ spine: string[]; nodes: TopicNode[]; showOpen?: boolean }>;

beforeAll(async () => {
  ({ default: NextTopic } = await import('../src/components/today/NextTopic'));
});

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('da:profiles', JSON.stringify([{ id: 'test', label: 'Test' }]));
  localStorage.setItem('da:profile', 'test');
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  getLearningGoal.mockImplementation(() => Promise.resolve(undefined));
});

const base = {
  path: '/topics/a1/x',
  level: 'A1',
  kind: 'grammar',
  title_en: 'x',
  title_ru: 'x',
  prerequisites: [] as string[],
  exerciseSets: [] as string[],
  vocabIds: [] as string[],
  readingIds: [] as string[],
} as const;
const nodes: TopicNode[] = [
  { ...base, id: 'basis', title_de: 'Basis' },
  { ...base, id: 'grammatik', title_de: 'Grammatik' },
  { ...base, id: 'ziel', title_de: 'Zielthema', prerequisites: ['grammatik'] },
] as TopicNode[];
const spine = ['basis', 'grammatik', 'ziel'];

describe('NextTopic and the learning goal', () => {
  test('with no goal it suggests the first open topic in spine order', async () => {
    render(<NextTopic spine={spine} nodes={nodes} />);
    expect(await screen.findByText('Basis')).toBeTruthy();
  });

  test('with a goal it suggests the first open topic on the goal route', async () => {
    getLearningGoal.mockImplementation(() => Promise.resolve({ topicId: 'ziel', setAt: 1 }));
    render(<NextTopic spine={spine} nodes={nodes} />);
    expect(await screen.findByText('Grammatik')).toBeTruthy();
    expect(screen.queryByText('Basis')).toBeNull();
  });
});

describe('NextTopic and the first open topic', () => {
  // "Basis" is worked through (its core set is done) and not mastered: one answer on one day.
  const worked = nodes.map((node) =>
    node.id === 'basis'
      ? {
          ...node,
          exerciseSets: ['a1/basis'],
          primaryPractice: { setId: 'a1/basis', itemIds: ['one'] },
        }
      : node,
  );
  const answered = [
    { id: 'x', setId: 'a1/basis', itemId: 'one', type: 'cloze', correct: true, ts: 1 },
  ] as unknown as store.Attempt[];

  afterEach(() => {
    getAttempts.mockImplementation(() => Promise.resolve([]));
  });

  test('names an unmastered topic behind the suggestion, with what it still lacks', async () => {
    getAttempts.mockImplementation(() => Promise.resolve(answered));
    render(<NextTopic spine={spine} nodes={worked} showOpen />);
    expect(await screen.findByText('Grammatik')).toBeTruthy();
    const open = screen.getByText('Basis').closest('a')!;
    expect(open.textContent).toContain('A1');
    expect(open.textContent).toContain('1/5');
    expect(open.textContent).toContain('1/2');
  });

  test('says nothing twice when the suggestion is the first open topic', async () => {
    render(<NextTopic spine={spine} nodes={worked} showOpen />);
    expect(await screen.findAllByText('Basis')).toHaveLength(1);
  });

  test('stays off where it is not asked for', async () => {
    getAttempts.mockImplementation(() => Promise.resolve(answered));
    render(<NextTopic spine={spine} nodes={worked} />);
    expect(await screen.findByText('Grammatik')).toBeTruthy();
    expect(screen.queryByText('Basis')).toBeNull();
  });
});
