/**
 * Fortschritt ships each headword once and rebuilds its three card-id groupings in the browser
 * (src/lib/vocab-groups.ts). A wrong id is silent: the bar reads no state for it, and a learned
 * word shows as new. So the rebuilt groups are held, over the real corpus, against the groupings
 * written out directly from the built cards — every group, the same ids in the same order.
 */
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { vocabFileSchema } from '@da/schema';
import { buildDeck, directionFamily } from '../src/lib/srs';
import { groupedDecksOf, vocabGroupsOf } from '../src/lib/vocab-groups';
import { deckCardRefs } from '../src/lib/vocab-mastery';

const root = join(process.cwd(), 'content/vocab');
const vocab = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.yaml'))
  .map((file) => vocabFileSchema.parse(YAML.parse(readFileSync(join(root, file), 'utf8'))));
const cards = vocab
  .flatMap((deck) => buildDeck(deck.id, deck.entries))
  .filter((card) => directionFamily(card.dir) === 'vocab');

// Through JSON, as the island receives it.
const shipped = JSON.parse(JSON.stringify(groupedDecksOf(vocab, cards))) as ReturnType<
  typeof groupedDecksOf
>;
const groups = vocabGroupsOf(shipped);

describe('the vocabulary groups rebuilt on Fortschritt', () => {
  test('the corpus is there to compare', () => {
    expect(vocab.length).toBeGreaterThan(100);
    expect(cards.some((card) => card.dir === 'de-x')).toBe(true);
    expect(vocab.some((deck) => deck.entries.some((e) => e.cards === 'recognition'))).toBe(true);
  });

  test('every card identity is rebuilt, in deck order', () => {
    expect(shipped.decks.flatMap(deckCardRefs).map((card) => card.id)).toEqual(
      cards.map((card) => card.id),
    );
  });

  test('levels, decks and parts of speech hold the same ids in the same order', () => {
    const idsWhere = (keep: (card: (typeof cards)[number]) => boolean) =>
      cards.filter(keep).map((card) => card.id);
    const levelOf = new Map(vocab.map((deck) => [deck.id, deck.level]));
    expect(groups).toEqual([
      {
        title: 'filter.level',
        items: [...new Set(vocab.map((deck) => deck.level))].sort().map((level) => ({
          id: level,
          label: level,
          cardIds: idsWhere((card) => levelOf.get(card.deckId) === level),
        })),
      },
      {
        title: 'vocab.groupTopic',
        items: vocab.map((deck) => ({
          id: deck.id,
          label: deck.title_de,
          cardIds: idsWhere((card) => card.deckId === deck.id),
        })),
      },
      {
        title: 'vocab.groupPos',
        items: [...new Set(cards.map((card) => card.pos))].sort().map((pos) => ({
          id: pos,
          label: pos,
          cardIds: idsWhere((card) => card.pos === pos),
        })),
      },
    ]);
  });
});
