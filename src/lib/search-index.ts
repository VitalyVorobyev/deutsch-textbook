/**
 * What the course search can find, assembled at build time from the same data the pages render.
 * Published as `data/search-<hash>.json` (./corpus-payload.ts); read by ./search.ts in the browser.
 *
 * Pure over plain inputs: `getSearchIndex` (./content.ts) hands it the collections. The learner's
 * own data is never in it.
 */
import type { Bilingual, Level, VocabEntry } from '@da/schema';
import { parseGlosses } from '@da/schema/gloss';
import { shownHeadword } from '@da/schema/headword';
import type { Gloss, SearchEntry, SearchIndex, SearchLine, SearchWord } from './search';
import { searchKey } from './search-key';
import { readingAnchor, topicPath } from './url';

interface Titled {
  title_de: string;
  title_en: string;
  title_ru: string;
  title_uk?: string;
}

interface Sources {
  topics: (Titled & {
    id: string;
    level: Level;
    outcomes: { de: string; en: string; ru: string; uk?: string }[];
    elements: { reading: string[] };
  })[];
  grammar: { de: string; en: string; focus?: string[]; taught_in?: string[] }[];
  /** focus tag → the topic that introduces it */
  focusOwner: Record<string, string>;
  readings: { id: string; title_de: string; text: string[] }[];
  discovery: (Titled & { id: string; level: Level; summary: Bilingual })[];
  pages: { href: string; title: string; en: string; ru: string; uk: string; de: string }[];
  /** The Muster decks that a reference page prints; a pattern is found through its page. */
  patterns: { href: string; entries: (Bilingual & { de: string })[] }[];
  decks: { id: string; level: Level; entries: VocabEntry[] }[];
}

const titles = (item: Titled): Gloss => ({
  en: item.title_en,
  ru: item.title_ru,
  ...(item.title_uk ? { uk: item.title_uk } : {}),
  // The German title is already on screen (src/CLAUDE.md, explanation strings).
  de: '',
});

const ARTICLE = { m: 'der', f: 'die', n: 'das' } as const;

/** As the word tables print it: a noun with its article, a reflexive verb with `sich`. */
function headword(entry: VocabEntry): string {
  return entry.pos === 'noun' && entry.gender
    ? `${ARTICLE[entry.gender]} ${entry.de}`
    : shownHeadword(entry);
}

/** The forms a learner may meet and look up, without those the headword already begins with. */
function otherForms(entry: VocabEntry): string {
  const known = searchKey(entry.de);
  const forms = [entry.plural, entry.praesens_3sg, entry.praeteritum, entry.partizip2]
    .flatMap((form) => form?.split(/[\s,/()]+/) ?? [])
    .filter((form) => form.length > 2 && !/^(?:die|sich|hat|ist)$/.test(form))
    .filter((form) => !known.startsWith(searchKey(form)));
  return [...new Set(forms)].join(' ');
}

/** `… haben (❌ Ich bin Hunger)`: an inventory row may end in the mistake it is about. */
const withoutMistake = (label: string) => label.replace(/\s*\(❌[^)]*\)/g, '');

export function buildSearchIndex(sources: Sources): SearchIndex {
  const grammarOf = new Map<string, SearchLine[]>();
  for (const point of sources.grammar) {
    const owners = [
      ...(point.focus ?? []).map((tag) => sources.focusOwner[tag]),
      ...(point.taught_in ?? []),
    ];
    for (const topic of new Set(owners)) {
      if (!topic) continue;
      const line = { show: withoutMistake(point.de), also: point.en };
      grammarOf.set(topic, [...(grammarOf.get(topic) ?? []), line]);
    }
  }

  const entries: SearchEntry[] = sources.topics.map((topic) => ({
    kind: 'topic',
    href: topicPath(topic),
    level: topic.level,
    title: topic.title_de,
    gloss: titles(topic),
    lines: [
      ...(grammarOf.get(topic.id) ?? []),
      ...topic.outcomes.map(({ de, en, ru, uk }) => ({ de, en, ru, ...(uk ? { uk } : {}) })),
    ],
  }));

  const patternsOf = new Map(sources.patterns.map((deck) => [deck.href, deck.entries]));
  for (const { href, title, en, ru, uk, de } of sources.pages) {
    const lines = patternsOf
      .get(href)
      ?.map((entry) => ({ show: entry.de, also: `${entry.en} ${entry.ru} ${entry.uk ?? ''}` }));
    entries.push({
      kind: 'reference',
      href,
      title,
      gloss: { en, ru, uk, de },
      ...(lines ? { lines } : {}),
    });
  }

  const readingById = new Map(sources.readings.map((reading) => [reading.id, reading]));
  for (const topic of sources.topics)
    for (const id of topic.elements.reading) {
      const reading = readingById.get(id);
      if (!reading) throw new Error(`Topic ${topic.id}: reading "${id}" not found`);
      entries.push({
        kind: 'reading',
        href: `${topicPath(topic)}#${readingAnchor(id)}`,
        level: topic.level,
        title: reading.title_de,
        under: topic.title_de,
        lines: reading.text.map((paragraph) =>
          parseGlosses(paragraph)
            .segments.map((part) => (part.kind === 'text' ? part.text : part.gloss.de))
            .join(''),
        ),
      });
    }
  for (const piece of sources.discovery)
    entries.push({
      kind: 'reading',
      href: `/entdecken/${piece.id}`,
      level: piece.level,
      title: piece.title_de,
      gloss: titles(piece),
      lines: [piece.summary],
    });

  return {
    entries,
    decks: sources.decks.map((deck) => [`/vocab/${deck.id}`, deck.level]),
    words: sources.decks.flatMap((deck, index) =>
      deck.entries.map((entry): SearchWord => [
        index,
        headword(entry),
        entry.en,
        entry.ru,
        entry.uk ?? '',
        otherForms(entry),
      ]),
    ),
  };
}
