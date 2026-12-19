/**
 * The Karten page's due counts (`src/lib/karten.ts`): each start button plans from card
 * identities rebuilt from a compact list, and must count exactly what the run it starts deals —
 * the run plans from the built cards of the corpus file.
 *
 * Every fixture states the fields its assertion reads: each card's deck, headword and direction,
 * each Muster entry's kind and level, each state's reps and due date, the gate's topic and deck
 * level, and the topic's `readAt`.
 */
import { describe, expect, test } from 'bun:test';
import type { MusterFile, VocabEntry } from '@da/schema';
import { buildDeck, buildMusterDeck, gradeCard, Rating, type CardDef } from '../src/lib/srs';
import {
  PATTERN_DAILY_NEW_CARDS,
  planReview,
  type ReviewContext,
  type ReviewGate,
} from '../src/lib/decks';
import type { TopicNode } from '../src/lib/mastery';
import type { StoredCard } from '../src/lib/store';
import { decksOf } from '../src/lib/vocab-mastery';
import { patternCardRefs, patternWordsOf, planCardRun, planKarten } from '../src/lib/karten';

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

const muster: MusterFile = {
  id: 'muster-rektion',
  kind: 'rektion',
  title_de: 'Rektion',
  title_en: 'Government',
  title_ru: 'Управление',
  entries: (['A1', 'A1', 'A2', 'B1'] as const).map((level, i) => ({
    id: `rektion-${i}`,
    de: `warten auf ${i}`,
    level,
    en: 'gloss',
    ru: 'глосса',
    frames: [{ de: 'Ich warte ___ Bus.', answer: 'auf den', en: 'meaning', ru: 'значение' }],
  })),
};

const now = new Date('2026-12-15T12:00:00');
const dueOld = (): StoredCard => ({
  ...gradeCard(undefined, Rating.Good, new Date(now.getTime() - 10 * 86_400_000)),
  due: new Date(now.getTime() - 86_400_000).toISOString(),
});
const notDue = (): StoredCard => ({
  ...gradeCard(undefined, Rating.Good, new Date(now.getTime() - 10 * 86_400_000)),
  due: new Date(now.getTime() + 30 * 86_400_000).toISOString(),
});

describe('patternWordsOf / patternCardRefs', () => {
  test('rebuild every pattern card id, and only those', () => {
    const cards = [...nouns(5), ...buildMusterDeck(muster)];
    const rebuilt = patternCardRefs(patternWordsOf(cards));
    const pattern = cards.filter((c) => c.dir === 'formen' || c.dir === 'muster');
    expect(rebuilt.map((c) => c.id).sort()).toEqual(pattern.map((c) => c.id).sort());
    for (const ref of rebuilt.filter((c) => c.dir === 'muster')) {
      const built = pattern.find((c) => c.id === ref.id)!;
      expect(ref.muster).toEqual({
        kind: built.muster!.kind,
        level: built.muster!.level,
        order: built.muster!.order,
      });
    }
    // the shapes the fresh order reads survive the round trip, Formen and Muster alike
    for (const ref of rebuilt) {
      const built = pattern.find((c) => c.id === ref.id)!;
      expect(ref.shapes).toEqual(built.shapes);
    }
  });
});

describe('planKarten', () => {
  // Words 0–11: production graded; 0–2 due in both directions, 3–11 not due. Two Formen cards due,
  // so ten are fresh — more than the pattern ration. Words 12–19 untouched: 16 fresh word cards.
  // The page builds the word list from the vocabulary decks alone, and the corpus file the runs
  // read holds both families.
  const words = nouns(20);
  const cards = [...words, ...buildMusterDeck(muster)];
  const states: Record<string, StoredCard> = {};
  for (let i = 0; i < 12; i++) {
    const state = i < 3 ? dueOld : notDue;
    states[`deck::Wort${i}::de-x`] = state();
    states[`deck::Wort${i}::x-de`] = state();
  }
  states['deck::Wort0::formen'] = dueOld();
  states['deck::Wort1::formen'] = dueOld();
  states['muster-rektion::rektion-0::muster'] = dueOld();

  test('each button counts what its run deals from the built cards', () => {
    const plans = planKarten(
      decksOf(words),
      patternWordsOf(cards),
      gate,
      ctx(states),
      { words: 15, patterns: PATTERN_DAILY_NEW_CARDS },
      now,
    );
    const wordRun = planReview(cards, gate, ctx(states), { dailyNewCap: 15, family: 'vocab', now });
    const patternRun = planReview(cards, gate, ctx(states), { family: 'pattern', now });

    expect(plans.words.dueCount).toBe(6);
    expect(plans.words.dueCount).toBe(wordRun.dueCount);
    expect(plans.words.freshCount).toBe(wordRun.freshCount);
    expect(plans.words.freshCount).toBeGreaterThan(0);

    expect(plans.patterns.dueCount).toBe(3);
    expect(plans.patterns.dueCount).toBe(patternRun.dueCount);
    expect(plans.patterns.freshCount).toBe(patternRun.freshCount);
    // and the same cards in the same order: the fresh order reads nothing the compact list drops
    const freshIds = (plan: { queue: readonly { id: string }[] }) =>
      plan.queue.filter((c) => !states[c.id]).map((c) => c.id);
    expect(freshIds(plans.patterns)).toEqual(freshIds(patternRun));
    expect(plans.patterns.queue.every((c) => c.dir === 'formen' || c.dir === 'muster')).toBe(true);
  });

  test('each count spends its own family’s daily budget, never the other’s', () => {
    const plan = (caps: { words: number; patterns: number }) =>
      planKarten(decksOf(words), patternWordsOf(cards), gate, ctx(states), caps, now);
    // 16 fresh word cards and 11 fresh pattern cards (10 Formen, 1 Muster at A1) are on offer.
    const words5 = plan({ words: 5, patterns: 5 });
    const words40 = plan({ words: 40, patterns: 5 });
    expect(words5.words.freshCount).toBe(5);
    expect(words40.words.freshCount).toBe(16);
    expect(words5.patterns.freshCount).toBe(5);
    expect(words40.patterns.freshCount).toBe(5);
    const patterns10 = plan({ words: 5, patterns: 10 });
    const patterns30 = plan({ words: 5, patterns: 30 });
    expect(patterns10.patterns.freshCount).toBe(10);
    expect(patterns30.patterns.freshCount).toBe(11);
    expect(patterns10.words.freshCount).toBe(5);
    expect(patterns30.words.freshCount).toBe(5);
  });
});

describe('planCardRun', () => {
  const words = nouns(30);
  const cards = [...words, ...buildMusterDeck(muster)];
  const states: Record<string, StoredCard> = {};
  for (let i = 0; i < 30; i++) states[`deck::Wort${i}::x-de`] = notDue();

  test('a gated run deals the learner’s chosen budget for its family', () => {
    for (const cap of [5, 10, 20, 30]) {
      const run = planCardRun(cards, gate, ctx(states), {
        family: 'pattern',
        dailyNewCap: cap,
        now,
      });
      expect(run.freshCount).toBe(cap);
      expect(run.queue.every((c) => c.dir === 'formen' || c.dir === 'muster')).toBe(true);
    }
  });

  test('an ungated run (one deck studied directly) is not rationed by the choice', () => {
    const run = planCardRun(cards, undefined, ctx(states), {
      family: 'vocab',
      dailyNewCap: 5,
      now,
    });
    expect(run.freshCount).toBe(planReview(cards, undefined, ctx(states), { now }).freshCount);
    expect(run.freshCount).toBe(15);
  });
});
