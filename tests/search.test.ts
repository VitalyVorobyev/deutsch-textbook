/**
 * The course search (src/lib/search.ts, src/lib/search-index.ts). What a learner types is rarely
 * what the page prints: `ae` for `ä`, no umlaut at all, е for ё, a plural, half a word. The first
 * part holds those spellings on a small index; the second reads the corpus, where a word that its
 * own headword does not find, or a link to an anchor that no page has, would be silent.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { YAML } from 'bun';
import { getCurriculum } from '@da/content/curriculum';
import { focusIntroducedBy } from '@da/content/focus-tags';
import { loadGrammarInventory } from '@da/content/grammar-coverage';
import type { Bilingual, Level, VocabEntry } from '@da/schema';
import { REFERENZ_GROUPS } from '../src/lib/referenz-pages';
import {
  excerpt,
  prepareIndex,
  search,
  type SearchIndex,
  type SearchKind,
} from '../src/lib/search';
import { buildSearchIndex } from '../src/lib/search-index';
import { searchKey } from '../src/lib/search-key';
import { isSearchShortcut } from '../src/lib/search-shortcut';

const INDEX: SearchIndex = {
  entries: [
    {
      kind: 'topic',
      href: '/topics/a2/dativ',
      level: 'A2',
      title: 'Der Dativ',
      gloss: { en: 'The dative case', ru: 'Дательный падеж', uk: 'Давальний відмінок', de: '' },
      lines: [
        { show: 'Dativ nach Präpositionen', also: 'dative prepositions' },
        {
          de: 'Ich kann sagen, wem ich helfe.',
          en: 'I can say who I help.',
          ru: 'Я могу сказать.',
        },
      ],
    },
    {
      kind: 'reading',
      href: '/topics/a2/dativ#text-dativ',
      level: 'A2',
      title: 'Der süße Brei',
      under: 'Der Dativ',
      lines: ['Eins zwei drei vier fünf sechs. Das Mädchen ging in den Wald und suchte Beeren.'],
    },
  ],
  decks: [
    ['/vocab/eins', 'A1'],
    ['/vocab/zwei', 'B1'],
  ],
  words: [
    [0, 'schon', 'already', 'уже', 'вже', ''],
    [0, 'schön', 'beautiful; nice', 'красивый', 'гарний', ''],
    [0, 'das Haus', 'house', 'дом', 'будинок', 'Häuser'],
    [0, 'fünf', 'five', 'пять', 'пʼять', ''],
    [0, 'die Karte', 'card', 'карточка', 'картка', 'Karten'],
    [1, 'die Fahrkarte', 'ticket', 'билет', 'квиток', 'Fahrkarten'],
    [1, 'sich gewöhnen', 'to get used to', 'привыкать', 'звикати', 'gewöhnt'],
    [1, 'der Käse', 'cheese', 'сыр; ещё сырок', 'сир', ''],
  ],
};
const prepared = prepareIndex(INDEX);
const titles = (query: string, kind: SearchKind = 'word') =>
  (search(prepared, query).find((group) => group.kind === kind)?.hits ?? []).map((h) => h.title);

describe('one key for every way to type a letter', () => {
  test.each([
    ['Käse', 'kaese', 'kase'],
    ['Straße', 'strasse', 'STRASSE'],
    ['über', 'ueber', 'uber'],
    ['ещё', 'еще', 'ЕЩЁ'],
    ['пʼять', "п'ять", 'п’ять'],
  ])('%s = %s = %s', (a, b, c) => {
    expect(searchKey(b)).toBe(searchKey(a));
    expect(searchKey(c)).toBe(searchKey(a));
  });
});

describe('finding', () => {
  test('a word by its headword, with or without article, umlaut or sich', () => {
    for (const query of ['Käse', 'kaese', 'kase', 'der Käse'])
      expect(titles(query)[0]).toBe('der Käse');
    for (const query of ['gewoehnen', 'sich gew']) expect(titles(query)).toEqual(['sich gewöhnen']);
  });

  test('a word by its meaning and by another form', () => {
    expect(titles('еще')).toEqual(['der Käse']);
    expect(titles('house')).toEqual(['das Haus']);
    expect(titles('будинок')).toEqual(['das Haus']);
    expect(titles('haeuser')).toEqual(['das Haus']);
  });

  test('the exact spelling comes first, the other one is still listed', () => {
    expect(titles('schon')).toEqual(['schon', 'schön']);
    expect(titles('schön')).toEqual(['schön', 'schon']);
  });

  test('part of a compound, after the word itself', () => {
    expect(titles('karte')).toEqual(['die Karte', 'die Fahrkarte']);
    expect(titles('art')).toEqual([]);
  });

  test('a topic by a grammar term or a can-do statement, which the hit then shows', () => {
    const line = (query: string) =>
      search(prepared, query).find((group) => group.kind === 'topic')?.hits[0]?.line;
    expect(line('prepositions')).toBe('Dativ nach Präpositionen');
    expect(line('wem')).toMatchObject({ en: 'I can say who I help.' });
    expect(line('дательный')).toBeUndefined();
    expect(titles('дательный', 'topic')).toEqual(['Der Dativ']);
  });

  test('a reading by a word of its text, shown with the words around it', () => {
    const [hit] = search(prepared, 'Maedchen')[0]!.hits;
    expect(hit!.title).toBe('Der süße Brei');
    expect(hit!.line).toContain('Das Mädchen ging');
    expect(excerpt('a b c d e f g', 'f')).toBe('… b c d e f g');
  });

  test('the group with the best match comes first; nothing matches nothing', () => {
    expect(search(prepared, 'Dativ').map((g) => g.kind)).toEqual(['topic']);
    expect(search(prepared, 'Haus')[0]!.kind).toBe('word');
    expect(search(prepared, ' … ')).toEqual([]);
    expect(search(prepared, 'qqqq')).toEqual([]);
  });

  test('a word leads to its row', () => {
    expect(search(prepared, 'Haus')[0]!.hits[0]!.href).toBe('/vocab/eins#wort-Haus');
  });
});

describe('the shortcut', () => {
  const event = (init: Partial<KeyboardEvent>, target: Element = document.body) =>
    ({
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      target,
      ...init,
    }) as KeyboardEvent;

  test('/ searches unless the learner is writing', () => {
    expect(isSearchShortcut(event({ key: '/' }), false)).toBe(true);
    // Shift+7 on a German keyboard
    expect(isSearchShortcut(event({ key: '/', shiftKey: true }), false)).toBe(true);
    expect(isSearchShortcut(event({ key: '/' }, document.createElement('input')), false)).toBe(
      false,
    );
    expect(isSearchShortcut(event({ key: '/' }, document.createElement('textarea')), false)).toBe(
      false,
    );
  });

  test('Ctrl K, but on a Mac only ⌘ K', () => {
    expect(isSearchShortcut(event({ key: 'k', ctrlKey: true }), false)).toBe(true);
    expect(isSearchShortcut(event({ key: 'k', ctrlKey: true }), true)).toBe(false);
    expect(isSearchShortcut(event({ key: 'k', metaKey: true }), true)).toBe(true);
    expect(isSearchShortcut(event({ key: 'k' }), false)).toBe(false);
  });
});

describe('the corpus', () => {
  const root = join(import.meta.dir, '..');
  const load = <T>(pattern: string) =>
    [...new Bun.Glob(pattern).scanSync(root)]
      .map((file) => file.replaceAll('\\', '/')) // Windows; ids are cut out of the path below
      .sort()
      .map((file) => ({ file, data: YAML.parse(readFileSync(join(root, file), 'utf8')) as T }));
  const decks = load<{ id: string; level: Level; entries: VocabEntry[] }>(
    'content/vocab/*.yaml',
  ).map(({ data }) => data);
  const nodes = getCurriculum().nodes;
  const index = buildSearchIndex({
    topics: nodes,
    grammar: loadGrammarInventory(),
    focusOwner: focusIntroducedBy,
    readings: load<{ title_de: string; text: string[] }>('content/reading/**/*.yaml').map(
      ({ file, data }) => ({
        ...data,
        id: file.slice('content/reading/'.length, -'.yaml'.length),
      }),
    ),
    discovery: [],
    pages: REFERENZ_GROUPS.flatMap((group) => group.cards),
    patterns: [
      {
        href: '/referenz/rektion',
        entries: load<{ entries: (Bilingual & { de: string })[] }>(
          'content/muster/muster-rektion.yaml',
        )[0]!.data.entries,
      },
    ],
    decks,
  });
  const rows = prepareIndex(index);

  test('every topic, reading and reference page is in it once', () => {
    const hrefs = index.entries.map((entry) => entry.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    const count = (kind: SearchKind) => index.entries.filter((entry) => entry.kind === kind).length;
    expect(count('topic')).toBe(nodes.length);
    expect(count('reading')).toBe(nodes.flatMap((node) => node.elements.reading).length);
    for (const page of index.entries.filter((entry) => entry.kind === 'reference'))
      expect(() => readFileSync(join(root, `src/pages${page.href}.astro`))).not.toThrow();
  });

  test('no two words share an address', () => {
    const hrefs = rows.filter((r) => r.hit.kind === 'word').map((r) => r.hit.href);
    expect(hrefs.length).toBe(decks.flatMap((deck) => deck.entries).length);
    expect(hrefs.filter((href, i) => hrefs.indexOf(href) !== i)).toEqual([]);
  });

  test('a gloss tag of a reading never reaches the learner', () => {
    const text = index.entries
      .flatMap((entry) => entry.lines ?? [])
      .filter((l) => typeof l === 'string');
    expect(text.length).toBeGreaterThan(100);
    expect(text.filter((line) => /\[\[|\]\]|::/.test(line))).toEqual([]);
  });

  test('a preposition with its verb finds the Rektion page', () => {
    const hit = search(rows, 'warten auf').find((group) => group.kind === 'reference')!.hits[0]!;
    expect(hit).toMatchObject({ href: '/referenz/rektion', line: 'warten auf + Akk' });
  });

  test('a word typed without umlauts is among the first hits', () => {
    const typed = (text: string) =>
      text.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
    const lost = decks
      .flatMap((deck) => deck.entries)
      .filter((entry) => /[äöüß]/.test(entry.de))
      .filter((_, i) => i % 7 === 0)
      .filter((entry) => {
        const words = search(rows, typed(entry.de)).find((group) => group.kind === 'word');
        return !words?.hits.slice(0, 5).some((hit) => hit.title.endsWith(entry.de));
      })
      .map((entry) => entry.de);
    expect(lost).toEqual([]);
  }, 30_000);
});
