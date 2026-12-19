/**
 * The daily session's pattern step (src/lib/session-steps.ts).
 *
 * The step's queue is the pattern family through the one queue rule — due cards first, fresh
 * ones under the pattern ration, capped — and the step exists only when that queue holds a card,
 * so a learner with no eligible Formen card sees the session as before. Step ids are stored in
 * the per-day resume point, so the order is read from `STEP_ORDER`, never from the ids.
 *
 * Every fixture states the fields its assertion reads: each card's deck, headword and direction,
 * each state's reps and due date, the gate's topic and deck level, and the topic's `readAt`.
 */
import { describe, expect, test } from 'bun:test';
import type { VocabEntry } from '@da/schema';
import { buildDeck, gradeCard, Rating, type CardDef } from '../src/lib/srs';
import { PATTERN_DAILY_NEW_CARDS, type ReviewContext, type ReviewGate } from '../src/lib/decks';
import type { TopicNode } from '../src/lib/mastery';
import type { StoredCard } from '../src/lib/store';
import {
  PATTERN_STEP_CARDS,
  VOCAB_STEP_CARDS,
  nextStep,
  planPatternStep,
  planVocabStep,
  sessionSteps,
  stepBefore,
  stepCards,
} from '../src/lib/session-steps';
import { planCardRun, planKarten, patternWordsOf } from '../src/lib/karten';
import { decksOf } from '../src/lib/vocab-mastery';
import { DAILY_NEW_CARDS } from '../src/lib/daily-new-cards';

const node: TopicNode = {
  id: 'basis',
  path: '/topics/a1/basis',
  level: 'A1',
  kind: 'grammar',
  title_de: 'basis',
  title_en: 'basis',
  title_ru: 'basis',
  prerequisites: [],
  exerciseSets: ['a1/basis'],
  vocabIds: ['deck'],
  readingIds: [],
  pretestId: 'a1/basis-pretest',
};
const gate: ReviewGate = { spine: ['basis'], nodes: [node], deckLevels: { deck: 'A1' }, doors: [] };
const ctx = (cards: Record<string, StoredCard>): ReviewContext => ({
  attempts: [],
  cards,
  topics: { basis: { readAt: 1 } },
});

/** `n` nouns with a plural, each built into its recognition, production and Formen cards. */
function nouns(n: number): CardDef[] {
  return buildDeck(
    'deck',
    Array.from({ length: n }, (_, i): VocabEntry => ({
      de: `Wort${i}`,
      pos: 'noun',
      gender: 'n',
      plural: `die Wort${i}e`,
      en: 'gloss',
      ru: 'глосса',
      example_de: 'Ein Satz.',
      example_en: 'A sentence.',
      example_ru: 'Предложение.',
      accept: [],
      cards: 'both',
    })),
  );
}

const now = new Date('2026-12-15T12:00:00');
/** Graded once, on an earlier day, and due now. */
const dueOld = (): StoredCard => ({
  ...gradeCard(undefined, Rating.Good, new Date(now.getTime() - 10 * 86_400_000)),
  due: new Date(now.getTime() - 86_400_000).toISOString(),
});
/** Graded once, on an earlier day, and not due for a month. */
const notDue = (): StoredCard => ({
  ...gradeCard(undefined, Rating.Good, new Date(now.getTime() - 10 * 86_400_000)),
  due: new Date(now.getTime() + 30 * 86_400_000).toISOString(),
});

describe('planPatternStep', () => {
  test('a profile with no production card graded has no pattern step', () => {
    const cards = nouns(5);
    // Recognition cards started, production cards not: no Formen card is eligible.
    const states = Object.fromEntries(
      cards.filter((c) => c.dir === 'de-x').map((c) => [c.id, notDue()]),
    );
    const plan = planPatternStep(cards, gate, ctx(states), PATTERN_DAILY_NEW_CARDS, now);
    expect(plan.total).toBe(0);
    expect(sessionSteps({ probes: false, patternCards: plan.total })).toEqual([1, 2, 3]);
  });

  test('deals Formen cards only: due first, then fresh under the pattern ration', () => {
    const cards = nouns(12);
    const states: Record<string, StoredCard> = {};
    // Every word's production card is past "new", so every Formen card is eligible …
    for (let i = 0; i < 12; i++) states[`deck::Wort${i}::x-de`] = notDue();
    // … and two Formen cards are due.
    states['deck::Wort0::formen'] = dueOld();
    states['deck::Wort1::formen'] = dueOld();
    const plan = planPatternStep(cards, gate, ctx(states), PATTERN_DAILY_NEW_CARDS, now);
    expect(plan.queue.every((c) => c.dir === 'formen')).toBe(true);
    expect(plan.dueCount).toBe(2);
    expect(plan.freshCount).toBe(PATTERN_DAILY_NEW_CARDS);
    expect(
      plan.queue
        .slice(0, 2)
        .map((c) => c.id)
        .sort(),
    ).toEqual(['deck::Wort0::formen', 'deck::Wort1::formen']);
    expect(sessionSteps({ probes: false, patternCards: plan.total })).toEqual([1, 4, 2, 3]);
  });

  test('caps the step at PATTERN_STEP_CARDS and offers the rest as remaining', () => {
    const n = PATTERN_STEP_CARDS + 4;
    const cards = nouns(n);
    const states: Record<string, StoredCard> = {};
    for (let i = 0; i < n; i++) {
      states[`deck::Wort${i}::x-de`] = notDue();
      states[`deck::Wort${i}::formen`] = dueOld();
    }
    const plan = planPatternStep(cards, gate, ctx(states), PATTERN_DAILY_NEW_CARDS, now);
    expect(plan.total).toBe(PATTERN_STEP_CARDS);
    expect(plan.freshCount).toBe(0);
    expect(plan.dueRemaining).toBe(4);
  });
});

/** Graded once, today: a card introduced today, not due again for days. */
const gradedToday = (): StoredCard => gradeCard(undefined, Rating.Good, now);

describe('each card step is sized by its family’s daily budget', () => {
  test('a step holds its base length, or the daily budget when that is larger', () => {
    expect(stepCards(VOCAB_STEP_CARDS, 5)).toBe(VOCAB_STEP_CARDS);
    expect(stepCards(VOCAB_STEP_CARDS, DAILY_NEW_CARDS)).toBe(VOCAB_STEP_CARDS);
    expect(stepCards(VOCAB_STEP_CARDS, 40)).toBe(40);
    expect(stepCards(PATTERN_STEP_CARDS, PATTERN_DAILY_NEW_CARDS)).toBe(PATTERN_STEP_CARDS);
    expect(stepCards(PATTERN_STEP_CARDS, 30)).toBe(30);
  });

  test('the pattern step deals the learner’s pattern budget, and grows to hold it', () => {
    const cards = nouns(40);
    const states: Record<string, StoredCard> = {};
    for (let i = 0; i < 40; i++) states[`deck::Wort${i}::x-de`] = notDue();
    for (const cap of [5, 10, 15, 20, 30]) {
      const plan = planPatternStep(cards, gate, ctx(states), cap, now);
      expect(plan.freshCount).toBe(cap);
    }
  });

  test('a raised pattern budget lengthens the step for due cards too', () => {
    const n = 25;
    const cards = nouns(n);
    const states: Record<string, StoredCard> = {};
    for (let i = 0; i < n; i++) {
      states[`deck::Wort${i}::x-de`] = notDue();
      states[`deck::Wort${i}::formen`] = dueOld();
    }
    expect(planPatternStep(cards, gate, ctx(states), PATTERN_DAILY_NEW_CARDS, now).total).toBe(
      PATTERN_STEP_CARDS,
    );
    expect(planPatternStep(cards, gate, ctx(states), 20, now).total).toBe(20);
  });

  test('the vocabulary step follows the word budget by the same rule', () => {
    const cards = nouns(60);
    // Two word cards due: the top-up adds new ones.
    const states: Record<string, StoredCard> = {
      'deck::Wort0::de-x': dueOld(),
      'deck::Wort0::x-de': dueOld(),
    };
    const at = (cap: number) => planVocabStep(cards, gate, ctx(states), cap, now);
    expect(at(DAILY_NEW_CARDS).total).toBe(VOCAB_STEP_CARDS);
    expect(at(5).total).toBe(2 + 5);
    expect(at(40).total).toBe(40);
    expect(at(40).queue.every((c) => c.dir === 'de-x' || c.dir === 'x-de')).toBe(true);
  });
});

describe('the pattern budget is one per day, across every surface', () => {
  // 30 nouns with their production card graded: 30 Formen cards could be new today.
  const cards = nouns(30);
  const base: Record<string, StoredCard> = {};
  for (let i = 0; i < 30; i++) base[`deck::Wort${i}::x-de`] = notDue();
  const cap = 15;
  const surfaces = (states: Record<string, StoredCard>) => ({
    step: planPatternStep(cards, gate, ctx(states), cap, now).freshCount,
    run: planCardRun(cards, gate, ctx(states), { family: 'pattern', dailyNewCap: cap, now })
      .freshCount,
    karten: planKarten(
      decksOf(cards),
      patternWordsOf(cards),
      gate,
      ctx(states),
      { words: DAILY_NEW_CARDS, patterns: cap },
      now,
    ).patterns.freshCount,
  });

  test('every surface offers the same budget before anything is graded', () => {
    expect(surfaces(base)).toEqual({ step: cap, run: cap, karten: cap });
  });

  test('cards one surface introduced today are spent for every other', () => {
    // The Karten run graded ten new Formen cards today: the session and Heute offer five more.
    const states = { ...base };
    for (let i = 0; i < 10; i++) states[`deck::Wort${i}::formen`] = gradedToday();
    expect(surfaces(states)).toEqual({ step: 5, run: 5, karten: 5 });
    // and once the budget is spent, a reload deals none
    for (let i = 10; i < 15; i++) states[`deck::Wort${i}::formen`] = gradedToday();
    expect(surfaces(states)).toEqual({ step: 0, run: 0, karten: 0 });
  });

  test('word cards introduced today never spend the pattern budget', () => {
    const states = { ...base };
    for (let i = 0; i < 30; i++) states[`deck::Wort${i}::de-x`] = gradedToday();
    expect(surfaces(states)).toEqual({ step: cap, run: cap, karten: cap });
  });
});

describe('session step order', () => {
  test('probes → cards → pattern cards → training → next topic, each optional step only when present', () => {
    expect(sessionSteps({ probes: true, patternCards: 3 })).toEqual([0, 1, 4, 2, 3]);
    expect(sessionSteps({ probes: true, patternCards: 0 })).toEqual([0, 1, 2, 3]);
    expect(sessionSteps({ probes: false, patternCards: 0 })).toEqual([1, 2, 3]);
  });

  test('the step after the cards is the pattern step when it exists, else training', () => {
    expect(nextStep([1, 4, 2, 3], 1)).toBe(4);
    expect(nextStep([1, 2, 3], 1)).toBe(2);
    expect(nextStep([1, 4, 2, 3], 4)).toBe(2);
    // a resume point at a step that no longer exists today moves on, never back
    expect(nextStep([1, 2, 3], 4)).toBe(2);
    expect(nextStep([1, 2, 3], 3)).toBe(3);
  });

  test('order is by position, not by id: the pattern step (4) comes before training (2)', () => {
    expect(stepBefore(4, 2)).toBe(true);
    expect(stepBefore(1, 4)).toBe(true);
    expect(stepBefore(2, 4)).toBe(false);
  });
});
