/**
 * The Karten page's two start buttons and what they count: one card family each (ADR 0029) —
 * word cards, and pattern cards (Formen and Muster) — planned by the same rule as the run the
 * button starts, so the number on the button is the number of cards the run deals.
 *
 * The page counts from card identities rebuilt from a compact list, never from the built cards:
 * those carry every gloss, example and frame and weigh megabytes (src/lib/corpus-payload.ts).
 * Word cards rebuild through `decksOf`/`deckCardRefs` as Heute's tile does; pattern cards through
 * `patternWordsOf`/`patternCardRefs` below.
 */
import { planReview, type ReviewContext, type ReviewGate, type ReviewPlanResult } from './decks';
import { patternKind, type PatternShape } from './pattern-pacing';
import { cardId, type CardFamily, type CardRef, type MusterRank } from './srs';
import { deckCardRefs, type DeckWords } from './vocab-mastery';

/**
 * A deck's pattern cards reduced to what queue planning reads, including the shapes the fresh
 * order reads (`orderPatternFresh`), so the button's plan is the run's plan card for card.
 */
export interface PatternWords {
  /** headwords with a Formen card, per vocabulary deck: nouns (a plural) and verbs apart */
  formen: Array<{ deckId: string; plurals: string[]; verbs: string[] }>;
  /** every Muster card: its deck, entry id, rank (kind, level, file order), shapes and, for an
      Umformung card, the focus tags its entry names */
  muster: Array<
    {
      deckId: string;
      de: string;
      shapes: readonly PatternShape[];
      focus?: readonly string[];
    } & MusterRank
  >;
}

export function patternWordsOf(cards: readonly CardRef[]): PatternWords {
  const formen = new Map<string, { plurals: string[]; verbs: string[] }>();
  const muster: PatternWords['muster'] = [];
  for (const card of cards) {
    if (card.dir === 'formen') {
      const deck = formen.get(card.deckId) ?? { plurals: [], verbs: [] };
      (patternKind(card) === 'verb' ? deck.verbs : deck.plurals).push(card.de);
      formen.set(card.deckId, deck);
    } else if (card.dir === 'muster' && card.muster) {
      const { kind, level, order } = card.muster;
      muster.push({
        deckId: card.deckId,
        de: card.de,
        shapes: card.shapes ?? [],
        ...(card.focus?.length ? { focus: card.focus } : {}),
        kind,
        level,
        order,
      });
    }
  }
  return { formen: [...formen].map(([deckId, words]) => ({ deckId, ...words })), muster };
}

/** The pattern card identities `patternWordsOf` was built from, through the same `cardId`. */
export function patternCardRefs({ formen, muster }: PatternWords): CardRef[] {
  const formenRef = (deckId: string, de: string, shape: PatternShape): CardRef => ({
    id: cardId(deckId, de, 'formen'),
    deckId,
    de,
    dir: 'formen',
    shapes: [shape],
  });
  return [
    ...formen.flatMap(({ deckId, plurals, verbs }) => [
      ...plurals.map((de) => formenRef(deckId, de, 'formenPlural')),
      ...verbs.map((de) => formenRef(deckId, de, 'formenVerb')),
    ]),
    ...muster.map(({ deckId, de, shapes, focus, kind, level, order }): CardRef => ({
      id: cardId(deckId, de, 'muster'),
      deckId,
      de,
      dir: 'muster',
      shapes,
      ...(focus?.length ? { focus } : {}),
      muster: { kind, level, order },
    })),
  ];
}

export interface KartenPlans {
  words: ReviewPlanResult<CardRef>;
  patterns: ReviewPlanResult<CardRef>;
}

/** The learner's daily new-card budget per family (src/lib/prefs.ts `getDailyNewCardsFor`). */
export interface DailyCaps {
  words: number;
  patterns: number;
}

/**
 * One card run's plan: the Karten runs, their buttons and Heute's two tiles all plan through
 * here, so a family's count is the same wherever it is shown. Gated, the run spends that family's
 * daily budget (`dailyNewCap`), which also sizes it. Ungated — one deck studied directly — it
 * stays unrationed, as `planReview` defaults it. Neither run caps its length.
 */
export function planCardRun<C extends CardRef>(
  cards: readonly C[],
  gate: ReviewGate | undefined,
  ctx: ReviewContext,
  { family, dailyNewCap, now }: { family: CardFamily; dailyNewCap: number; now?: Date },
): ReviewPlanResult<C> {
  return planReview(cards, gate, ctx, {
    family,
    dailyNewCap: gate ? dailyNewCap : undefined,
    now,
  });
}

/** Both buttons' plans, with the options of the run each starts. */
export function planKarten(
  decks: readonly DeckWords[],
  patterns: PatternWords,
  gate: ReviewGate,
  ctx: ReviewContext,
  caps: DailyCaps,
  now?: Date,
): KartenPlans {
  return {
    words: planCardRun(decks.flatMap(deckCardRefs), gate, ctx, {
      family: 'vocab',
      dailyNewCap: caps.words,
      now,
    }),
    patterns: planCardRun(patternCardRefs(patterns), gate, ctx, {
      family: 'pattern',
      dailyNewCap: caps.patterns,
      now,
    }),
  };
}
