/**
 * Heute's counts, next topic, delayed-check card and optional reading come from ONE island
 * (`HeuteIsland`), portalled into the static page's `[data-heute]` slots, so the topic graph is in
 * the page once. Two things are silent when broken:
 *
 *  - **Each part lands in its own slot**: a word count on the pattern tile is a plausible number
 *    in the wrong place, and a slot name the page and the island spell differently is an empty tile.
 *  - **A read that has not come back shows no number** (ADR 0006), never a confident 0.
 *
 * The store reads are mocked process-wide (`mock.module`), so `afterAll` hands the real
 * implementations back — see curriculum-path-loading.test.tsx for why that matters.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import { cleanup, render, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ComponentProps, ComponentType } from 'react';
import { State } from 'ts-fsrs';
import type HeuteIslandType from '../src/components/today/HeuteIsland';
import * as store from '../src/lib/store';

const real = {
  getAttempts: store.getAttempts,
  getCardStates: store.getCardStates,
  getTopicsState: store.getTopicsState,
  getLearningGoal: store.getLearningGoal,
  getDiscoveryRead: store.getDiscoveryRead,
};
const getAttempts = mock(real.getAttempts);
const getCardStates = mock(real.getCardStates);
const getTopicsState = mock(real.getTopicsState);
const getLearningGoal = mock(real.getLearningGoal);
const getDiscoveryRead = mock(real.getDiscoveryRead);
mock.module('../src/lib/store', () => ({
  ...store,
  getAttempts,
  getCardStates,
  getTopicsState,
  getLearningGoal,
  getDiscoveryRead,
}));
afterAll(() => {
  getAttempts.mockImplementation(real.getAttempts);
  getCardStates.mockImplementation(real.getCardStates);
  getTopicsState.mockImplementation(real.getTopicsState);
  getLearningGoal.mockImplementation(real.getLearningGoal);
  getDiscoveryRead.mockImplementation(real.getDiscoveryRead);
});

let HeuteIsland: ComponentType<ComponentProps<typeof HeuteIslandType>>;
beforeAll(async () => {
  ({ default: HeuteIsland } = await import('../src/components/today/HeuteIsland'));
});

const SLOTS = ['probes', 'words', 'patterns', 'next', 'reading'] as const;
const slot = (name: (typeof SLOTS)[number]) =>
  document.querySelector<HTMLElement>(`[data-heute="${name}"]`)!;

const due = (): store.StoredCard => ({
  due: '2020-01-01T00:00:00.000Z',
  stability: 1,
  difficulty: 5,
  elapsed_days: 0,
  scheduled_days: 1,
  learning_steps: 0,
  reps: 1,
  lapses: 0,
  state: State.Review,
});

const props: ComponentProps<typeof HeuteIslandType> = {
  spine: ['basis'],
  nodes: [
    {
      id: 'basis',
      path: '/topics/a1/basis',
      level: 'A1',
      kind: 'grammar',
      title_de: 'Basis',
      title_en: 'Basics',
      title_ru: 'Основы',
      prerequisites: [],
      exerciseSets: [],
      vocabIds: [],
      readingIds: [],
    },
  ],
  doors: [],
  deckLevels: { essen: 'A1' },
  decks: [{ id: 'essen', words: ['Brot'], recognitionOnly: [] }],
  patterns: { formen: [{ deckId: 'essen', plurals: ['Brot'], verbs: [] }], muster: [] },
  families: [],
  checkpoints: [],
  pieces: [
    {
      id: 'a1/stueck',
      level: 'A1',
      title_de: 'Lesestück',
      title_en: 'A piece',
      title_ru: 'Текст',
      path: '/entdecken/a1/stueck',
    },
  ],
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('da:profiles', JSON.stringify([{ id: 'test', label: 'Test' }]));
  localStorage.setItem('da:profile', 'test');
  getAttempts.mockImplementation(() => Promise.resolve([]));
  getTopicsState.mockImplementation(() => Promise.resolve({}));
  getLearningGoal.mockImplementation(() => Promise.resolve(undefined));
  getDiscoveryRead.mockImplementation(() => Promise.resolve({}));
  document.body.innerHTML = SLOTS.map((name) => `<div data-heute="${name}"></div>`).join('');
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  localStorage.clear();
});
const mount = () =>
  render(<HeuteIsland {...props} />, {
    container: document.body.appendChild(document.createElement('div')),
  });

describe('HeuteIsland', () => {
  test('the page has exactly the slots the island fills', () => {
    const page = readFileSync(join(process.cwd(), 'src/pages/index.astro'), 'utf8');
    const named = [...page.matchAll(/data-heute="([a-z]+)"|slot: '([a-z]+)'/g)].map(
      (match) => match[1] ?? match[2],
    );
    expect(named.sort()).toEqual([...SLOTS].sort());
  });

  test('each part renders in its own slot, each tile counting its own card family', async () => {
    getCardStates.mockImplementation(() =>
      Promise.resolve({
        'essen::Brot::de-x': due(),
        'essen::Brot::x-de': due(),
        'essen::Brot::formen': due(),
      }),
    );
    mount();
    await waitFor(() => expect(slot('next').textContent).toContain('Basis'));
    await waitFor(() => expect(slot('reading').textContent).toContain('Lesestück'));
    await waitFor(() => expect(slot('words').querySelector('.text-4xl')?.textContent).toBe('2'));
    await waitFor(() => expect(slot('patterns').querySelector('.text-4xl')?.textContent).toBe('1'));
    expect(slot('probes').childElementCount).toBe(0);
  });

  test('while the card read is in flight neither tile shows a number', async () => {
    getCardStates.mockImplementation(() => new Promise(() => {}));
    mount();
    await Promise.resolve();
    expect(slot('words').childElementCount).toBe(0);
    expect(slot('patterns').childElementCount).toBe(0);
  });
});
