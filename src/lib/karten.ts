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
import { cardId, type CardRef, type MusterRank } from './srs';
import { deckCardRefs, type DeckWords } from './vocab-mastery';

/**
 * A deck's pattern cards reduced to what queue planning reads, including the shapes the fresh
 * order reads (`orderPatternFresh`), so the button's plan is the run's plan card for card.
 */
export interface PatternWords {
  /** headwords with a Formen card, per vocabulary deck: nouns (a plural) and verbs apart */
  formen: Array<{ deckId: string; plurals: string[]; verbs: string[] }>;
  /** every Muster card: its deck, entry id, rank (kind, level, file order) and shapes */
  muster: Array<{ deckId: string; de: string; shapes: readonly PatternShape[] } & MusterRank>;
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
    ...muster.map(({ deckId, de, shapes, kind, level, order }): CardRef => ({
      id: cardId(deckId, de, 'muster'),
      deckId,
      de,
      dir: 'muster',
      shapes,
      muster: { kind, level, order },
    })),
  ];
}

export interface KartenPlans {
  words: ReviewPlanResult<CardRef>;
  patterns: ReviewPlanResult<CardRef>;
}

/**
 * Both buttons' plans, with the options of the run each starts: the word run spends the learner's
 * daily budget (`dailyNewCap`), the pattern run its family's own ration (planReview's default
 * under a gate). Neither run caps its length, so neither plan does.
 */
export function planKarten(
  decks: readonly DeckWords[],
  patterns: PatternWords,
  gate: ReviewGate,
  ctx: ReviewContext,
  dailyNewCap: number,
  now?: Date,
): KartenPlans {
  const words = decks.flatMap(deckCardRefs);
  return {
    words: planReview(words, gate, ctx, { dailyNewCap, family: 'vocab', now }),
    patterns: planReview(patternCardRefs(patterns), gate, ctx, { family: 'pattern', now }),
  };
}
