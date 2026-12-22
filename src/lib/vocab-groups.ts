/**
 * Fortschritt's vocabulary bars group the same words three ways: by level, by deck and by part of
 * speech. The page ships each headword once, with its deck's level and title and its part of
 * speech, and the island rebuilds the groups' card ids. Three written-out lists of card ids are
 * the same words three times over: a megabyte of island props, growing with every deck.
 */
import type { CardRef } from './srs';
import type { StringKey } from './strings';
import { deckCardRefs, deckWords, type DeckWords } from './vocab-mastery';

export interface VocabGroup {
  id: string;
  label: string;
  cardIds: string[];
}

/** Group titles are chrome-string keys, rendered by `VocabularyProgress`. */
export type VocabGroups = Array<{ title: StringKey; items: VocabGroup[] }>;

/** Every vocabulary deck in compact form: what `vocabGroupsOf` needs and nothing more. */
export interface GroupedDecks {
  /** the parts of speech in use, sorted; a deck's `pos` points into this list */
  pos: string[];
  decks: Array<
    DeckWords & {
      level: string;
      title: string;
      /** one base-36 digit per entry of `words`: its part of speech, as an index into `pos` */
      pos: string;
    }
  >;
}

/** `cards` is the vocabulary family alone: a Formen card is a pattern card (ADR 0029). */
export function groupedDecksOf(
  decks: ReadonlyArray<{ id: string; level: string; title_de: string }>,
  cards: ReadonlyArray<CardRef & { pos: string }>,
): GroupedDecks {
  const pos = [...new Set(cards.map((card) => card.pos))].sort();
  return {
    pos,
    decks: decks.map(({ id, level, title_de }) => {
      const deckCards = cards.filter((card) => card.deckId === id);
      const words = deckWords(id, deckCards);
      const posOf = new Map(deckCards.map((card) => [card.de, pos.indexOf(card.pos)]));
      return {
        ...words,
        level,
        title: title_de,
        pos: words.words.map((de) => posOf.get(de)!.toString(36)).join(''),
      };
    }),
  };
}

/** The three groupings, in page order. */
export function vocabGroupsOf({ pos, decks }: GroupedDecks): VocabGroups {
  const ids = (deck: DeckWords) => deckCardRefs(deck).map((card) => card.id);
  // A new level appears the day its first deck ships: CEFR names sort correctly as strings.
  const levels = [...new Set(decks.map((deck) => deck.level))].sort();
  return [
    {
      title: 'filter.level',
      items: levels.map((level) => ({
        id: level,
        label: level,
        cardIds: decks.filter((deck) => deck.level === level).flatMap(ids),
      })),
    },
    {
      title: 'vocab.groupTopic',
      items: decks.map((deck) => ({ id: deck.id, label: deck.title, cardIds: ids(deck) })),
    },
    {
      title: 'vocab.groupPos',
      items: pos.map((name, index) => ({
        id: name,
        label: name,
        cardIds: decks.flatMap((deck) =>
          ids({
            ...deck,
            words: deck.words.filter((_, i) => parseInt(deck.pos[i]!, 36) === index),
          }),
        ),
      })),
    },
  ];
}
