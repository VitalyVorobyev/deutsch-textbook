/**
 * The course search, browser side: the shape of the index (built by ./search-index.ts, fetched when
 * the learner opens the search) and the matching over it. Pure, so it is tested without a DOM.
 *
 * Every text is compared through `searchKey`, which makes `ae`, `ä` and `a` one letter and ё an е.
 * Because that joins more words than it should, the exact spelling decides the order, never what is
 * found: `schon` lists *schon* before *schön*, `schön` the other way round.
 */
import { searchKey } from './search-key';
import { wordAnchor } from './url';

export type SearchKind = 'topic' | 'word' | 'reference' | 'reading';

export interface Gloss {
  en: string;
  ru: string;
  uk?: string;
  de?: string;
}

/**
 * Text that finds an entry without naming it: a paragraph of a reading, a can-do statement in the
 * four languages, or a grammar point or pattern shown in German with its glosses to find it by.
 */
export type SearchLine = string | Gloss | { show: string; also: string };

export interface SearchEntry {
  kind: Exclude<SearchKind, 'word'>;
  /** Root-absolute, without the site's base path. */
  href: string;
  level?: string;
  /** German. */
  title: string;
  gloss?: Gloss;
  /** A German line under a title that has no gloss: a reading's topic. Shown, never matched. */
  under?: string;
  lines?: SearchLine[];
}

/** `[deck, headword as shown, en, ru, uk, other forms]`: thousands of rows, so no keys. */
export type SearchWord = [number, string, string, string, string, string];

export interface SearchIndex {
  entries: SearchEntry[];
  /** `[href, level]` */
  decks: [string, string][];
  words: SearchWord[];
}

export interface SearchHit {
  kind: SearchKind;
  href: string;
  level?: string;
  title: string;
  gloss?: Gloss;
  under?: string;
  /** The line that matched, when neither the title nor its gloss did. */
  line?: string | Gloss;
}

export interface SearchGroup {
  kind: SearchKind;
  hits: SearchHit[];
}

/** One searchable row with everything already folded. */
interface Row {
  hit: SearchHit;
  /** the title without article or `sich`, as written, lower case */
  plain: string;
  bare: string;
  title: string;
  glosses: string[];
  /** each meaning of a gloss by itself: «стол, столик» is found exactly by «стол» */
  senses: string[];
  forms: string[];
  lines: { key: string; line: SearchLine }[];
}

export type PreparedIndex = Row[];

const LEADING = /^(?:der|die|das|sich) /;
/** What precedes the word itself in an English gloss. */
const GLOSS_LEADING = /^(?:to|the|a|an) /;
const LEVEL_ORDER = ['A1', 'A2', 'B1', 'B2'];
/** A compound is found by a part of it from this many letters on: `karte` in *Fahrkarte*. */
const INFIX_MIN = 4;

const startsWord = (key: string, query: string) => ` ${key}`.includes(` ${query}`);
const halves = (gloss: Gloss | undefined): string[] =>
  gloss ? [gloss.en, gloss.ru, gloss.uk ?? '', gloss.de ?? ''].filter((half) => half !== '') : [];

function row(hit: SearchHit, forms: string, lines: SearchLine[] = []): Row {
  const plain = hit.title.toLowerCase().replace(LEADING, '');
  const glosses = halves(hit.gloss);
  return {
    hit,
    plain,
    bare: searchKey(plain),
    title: searchKey(hit.title),
    glosses: glosses.map(searchKey),
    senses: glosses.flatMap((gloss) =>
      gloss
        .replace(/\([^)]*\)/g, '')
        .split(/[,;/]/)
        .map((sense) => searchKey(sense).replace(GLOSS_LEADING, '')),
    ),
    forms: forms === '' ? [] : forms.split(' ').map(searchKey),
    lines: lines.map((line) => ({
      line,
      key: searchKey(
        typeof line === 'string'
          ? line
          : 'show' in line
            ? `${line.show} ${line.also}`
            : halves(line).join(' '),
      ),
    })),
  };
}

/** Folds the whole index once, so that a keystroke only compares. */
export function prepareIndex(index: SearchIndex): PreparedIndex {
  return [
    ...index.entries.map(({ lines, ...hit }) => row(hit, '', lines)),
    ...index.words.map(([deck, title, en, ru, uk, forms]) => {
      const [href, level] = index.decks[deck]!;
      return row(
        {
          kind: 'word',
          href: `${href}#${wordAnchor(title)}`,
          level,
          title,
          gloss: { en, ru, ...(uk ? { uk } : {}) },
        },
        forms,
      );
    }),
  ];
}

/** Lower is better; `undefined` is no match. */
function rank(row: Row, query: { raw: string; key: string; words: string[] }): number | undefined {
  const { key, words } = query;
  if (row.plain === query.raw || row.hit.title.toLowerCase() === query.raw) return 0;
  if (row.bare === key || row.title === key) return 1;
  if (row.senses.includes(key) || row.forms.includes(key)) return 2;
  if (row.bare.startsWith(key)) return 3;
  if (startsWord(row.title, key)) return 4;
  if (row.glosses.some((gloss) => startsWord(gloss, key))) return 5;
  if (row.forms.some((form) => form.startsWith(key))) return 5;
  if ([row.title, ...row.glosses].some((text) => words.every((w) => startsWord(text, w)))) return 6;
  if (key.length >= INFIX_MIN && row.bare.includes(key)) return 7;
  if (row.lines.some((line) => startsWord(line.key, key))) return 8;
  if (row.lines.some((line) => words.every((w) => startsWord(line.key, w)))) return 9;
  return undefined;
}

/** The line that made the entry a hit, cut to the words around the match. */
function matchedLine(row: Row, query: { key: string; words: string[] }): string | Gloss {
  const { line } =
    row.lines.find((l) => startsWord(l.key, query.key)) ??
    row.lines.find((l) => query.words.every((w) => startsWord(l.key, w)))!;
  if (typeof line === 'string') return excerpt(line, query.words[0]!);
  return 'show' in line ? line.show : line;
}

const EXCERPT_BEFORE = 4;
const EXCERPT_WORDS = 14;

/** A few words of `text` around the first one that begins with `word`. */
export function excerpt(text: string, word: string): string {
  const words = text.split(/\s+/);
  const at = Math.max(
    0,
    words.findIndex((w) => startsWord(searchKey(w), word)),
  );
  const from = Math.max(0, at - EXCERPT_BEFORE);
  const to = from + EXCERPT_WORDS;
  return `${from > 0 ? '… ' : ''}${words.slice(from, to).join(' ')}${to < words.length ? ' …' : ''}`;
}

/**
 * Everything that matches, grouped by kind. The group with the best match comes first, so the entry
 * a learner meant is at the top whether it was a word or a topic.
 */
export function search(index: PreparedIndex, input: string): SearchGroup[] {
  const key = searchKey(input);
  if (key === '') return [];
  const query = { raw: input.trim().toLowerCase(), key, words: key.split(' ') };
  const groups = new Map<SearchKind, { rank: number; row: Row }[]>();
  for (const candidate of index) {
    const value = rank(candidate, query);
    if (value === undefined) continue;
    const group = groups.get(candidate.hit.kind);
    if (group) group.push({ rank: value, row: candidate });
    else groups.set(candidate.hit.kind, [{ rank: value, row: candidate }]);
  }
  const level = (r: Row) => LEVEL_ORDER.indexOf(r.hit.level ?? 'A1');
  return [...groups]
    .map(([kind, found]) => ({
      kind,
      found: found.sort(
        (a, b) =>
          a.rank - b.rank || level(a.row) - level(b.row) || a.row.bare.length - b.row.bare.length,
      ),
    }))
    .sort((a, b) => a.found[0]!.rank - b.found[0]!.rank)
    .map(({ kind, found }) => ({
      kind,
      hits: found.map(({ rank: value, row: r }) =>
        value >= 8 ? { ...r.hit, line: matchedLine(r, query) } : r.hit,
      ),
    }));
}
