/**
 * How much of what pattern cards could cover they do cover (ADR 0029).
 *
 * Two card families answer to two kinds of denominator. A Formen card is generated from a
 * vocabulary entry, so its denominator is a property of the vocabulary: the verbs whose
 * Präteritum is authored and the nouns with a real plural. A Muster card is authored, so its
 * denominators sit outside the deck: the vocabulary entries that govern a preposition (Rektion)
 * and the Sprachhandlungen of the DTZ list (Redemittel). The other kinds have no
 * outside list, so they are counted and never divided.
 *
 * The functions here are pure over plain inputs: a fixture states every field a figure depends
 * on. `musterCoverage` only reads the graph and the Handlungen list and calls them. There is
 * deliberately no composite score: the rows answer different questions.
 *
 * The one thing this module does not own is the rule for which entries get a Formen card, which
 * is `formenParts` in `src/lib/srs.ts`; the caller passes it in as `hasFormenCard`, so the rule
 * has a single home and this instrument cannot drift from the cards actually dealt.
 */
import {
  LEVELS,
  MUSTER_KINDS,
  type Level,
  type MusterEntry,
  type MusterKind,
  type VocabEntry,
} from '@da/schema';

/** The kinds with no outside list to divide by: their rows are counts, never coverage. */
const NO_DENOMINATOR: ReadonlySet<MusterKind> = new Set([
  'kollokation',
  'umformung',
  'deklination',
  'praeposition',
]);
import { loadAnchorSources } from './anchors';
import { contentGraph } from './graph';
import { repoRoot } from './repo-root';

/** The levels of the table's columns, then the total. */
export const COVERAGE_LEVELS = LEVELS;

export interface Cell {
  /** the numerator, or the count of a count row */
  n: number;
  /** the denominator; absent on a row that is only counted */
  d?: number;
}

export interface Row {
  id: string;
  label: string;
  cells: Record<Level, Cell>;
  total: Cell;
}

export interface VocabDeckInput {
  id: string;
  level: Level;
  entries: VocabEntry[];
}

export interface MusterDeckInput {
  id: string;
  kind: MusterKind;
  entries: Pick<MusterEntry, 'id' | 'de' | 'level' | 'handlung' | 'frames'>[];
}

export interface HandlungInput {
  key: string;
  level: Level;
  de: string;
}

export interface CoverageInput {
  vocab: VocabDeckInput[];
  muster: MusterDeckInput[];
  handlungen: HandlungInput[];
  /** whether `buildDeck` deals this entry a Formen card; the card rule lives in `srs.ts` */
  hasFormenCard: (entry: VocabEntry, deckId: string) => boolean;
}

export interface RektionPair {
  /** the deck the vocabulary entry sits in */
  deck: string;
  level: Level;
  de: string;
  valence: string;
  /** the prepositions the valence names */
  prepositions: string[];
}

export interface CoverageReport {
  levels: readonly Level[];
  rows: Row[];
  /** Muster entries per kind per level, zero cells included */
  musterEntries: Record<MusterKind, Record<Level, number>>;
  /** Kollokation frames per level (entries are in `musterEntries`) */
  kollokationFrames: Record<Level, number>;
  /** vocabulary entries that name a preposition and have no rektion Muster entry */
  rektionUnmatched: RektionPair[];
  /** rektion Muster entries naming a preposition that match no vocabulary entry */
  musterUnmatched: { id: string; de: string; level: Level }[];
  /** rektion Muster entries that govern a bare case (`helfen + Dat`): outside the denominator */
  musterCaseOnly: { id: string; de: string; level: Level }[];
  /** Handlungen no redemittel entry realises */
  handlungenMissing: HandlungInput[];
  /** `handlung` keys that redemittel entries use and the DTZ list does not name */
  handlungenUnknown: string[];
  /** redemittel entries that name no Handlung */
  redemittelWithoutHandlung: number;
}

const PREPOSITIONS = [
  'an',
  'auf',
  'aus',
  'bei',
  'durch',
  'für',
  'gegen',
  'in',
  'mit',
  'nach',
  'ohne',
  'über',
  'um',
  'unter',
  'von',
  'vor',
  'zu',
  'zwischen',
];

const prepAlt = PREPOSITIONS.join('|');
/**
 * A preposition (or a slash-joined group of them) followed by a case marker: `auf + Akk`,
 * `an / unter + Dat`, `um/gegen/für + Akk`. A bare `+ Akk`, `zu + Infinitiv` and a case-less
 * `mit` in prose do not match. `\b` is unusable here: it does not see `ü` as a letter.
 */
const PREP_PATTERN = new RegExp(
  `(?<![\\p{L}])((?:${prepAlt})(?:\\s*/\\s*(?:${prepAlt}))*)\\s*\\+\\s*(?:Akk|Dat|Gen)`,
  'gu',
);

/** The prepositions a `valence` / citation string names, in order, without duplicates. */
export function prepositionsIn(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(PREP_PATTERN)) {
    for (const prep of match[1].split('/')) {
      const p = prep.trim();
      if (!found.includes(p)) found.push(p);
    }
  }
  return found;
}

/** The headword of a government entry: reflexive `sich` dropped, case folded. */
export function headLemma(text: string): string {
  return text
    .normalize('NFC')
    .trim()
    .replace(/^sich\s+/i, '')
    .trim()
    .toLowerCase();
}

/**
 * A Muster rektion citation (`sich bewerben um + Akk, bei + Dat`) as the key it is matched on:
 * the head lemma, the words before the first preposition, and every preposition it names.
 */
export function parseRektion(de: string): { head: string; prepositions: string[] } {
  const prepositions = prepositionsIn(de);
  const first = new RegExp(PREP_PATTERN.source, 'u').exec(de);
  const head = headLemma(first ? de.slice(0, first.index) : de.replace(/\+.*$/, ''));
  return { head, prepositions };
}

/** Parts of speech that can govern a preposition: a preposition's own `valence` is its case. */
const GOVERNING_POS = new Set<string>(['verb', 'adj', 'noun']);

/**
 * The vocabulary entries whose `valence` names a preposition. A `+ Akk`-only valence has none,
 * and neither has a phrase (its preposition is a part of the phrase, not a governed slot).
 */
export function rektionPairs(vocab: VocabDeckInput[]): RektionPair[] {
  const out: RektionPair[] = [];
  for (const deck of vocab)
    for (const e of deck.entries) {
      if (!e.valence || !GOVERNING_POS.has(e.pos)) continue;
      const prepositions = prepositionsIn(e.valence);
      if (prepositions.length === 0) continue;
      out.push({
        deck: deck.id,
        level: deck.level,
        de: e.de,
        valence: e.valence,
        prepositions,
      });
    }
  return out;
}

const emptyLevels = <T>(make: () => T): Record<Level, T> =>
  Object.fromEntries(LEVELS.map((l) => [l, make()])) as Record<Level, T>;

function row(id: string, label: string, perLevel: Record<Level, Cell>): Row {
  const cells = perLevel;
  const hasD = LEVELS.some((l) => cells[l].d !== undefined);
  const total: Cell = {
    n: LEVELS.reduce((s, l) => s + cells[l].n, 0),
    ...(hasD ? { d: LEVELS.reduce((s, l) => s + (cells[l].d ?? 0), 0) } : {}),
  };
  return { id, label, cells, total };
}

export function computeCoverage(input: CoverageInput): CoverageReport {
  const rows: Row[] = [];

  // --- Formen -----------------------------------------------------------
  const verbs = emptyLevels(() => ({ n: 0, d: 0 }));
  const verbsExcluded = emptyLevels(() => ({ n: 0 }));
  const nouns = emptyLevels(() => ({ n: 0, d: 0 }));
  const nounsExcluded = emptyLevels(() => ({ n: 0 }));
  for (const deck of input.vocab)
    for (const e of deck.entries) {
      const verb = e.pos === 'verb' && !!e.praeteritum;
      const noun = e.pos === 'noun' && !!e.plural && e.plural !== '—';
      if (!verb && !noun) continue;
      const [cell, excluded] = verb
        ? [verbs[deck.level], verbsExcluded[deck.level]]
        : [nouns[deck.level], nounsExcluded[deck.level]];
      cell.d += 1;
      if (input.hasFormenCard(e, deck.id)) cell.n += 1;
      if (e.cards === 'recognition') excluded.n += 1;
    }
  rows.push(row('formen-verben', 'Formen · verbs with a card / with a Präteritum', verbs));
  rows.push(
    row('formen-verben-ausgeschlossen', '  of which excluded: cards: recognition', verbsExcluded),
  );
  rows.push(row('formen-nomen', 'Formen · nouns with a card / with a real plural', nouns));
  rows.push(
    row('formen-nomen-ausgeschlossen', '  of which excluded: cards: recognition', nounsExcluded),
  );

  // --- Rektion ------------------------------------------------------------
  const rektionDecks = input.muster.filter((d) => d.kind === 'rektion');
  const parsed = rektionDecks.flatMap((d) =>
    d.entries.map((e) => ({ entry: e, ...parseRektion(e.de), used: false })),
  );
  const pairs = rektionPairs(input.vocab);
  const rektion = emptyLevels(() => ({ n: 0, d: 0 }));
  const rektionUnmatched: RektionPair[] = [];
  for (const pair of pairs) {
    const head = headLemma(pair.de);
    const hits = parsed.filter(
      (p) => p.head === head && p.prepositions.some((prep) => pair.prepositions.includes(prep)),
    );
    rektion[pair.level].d += 1;
    if (hits.length > 0) {
      rektion[pair.level].n += 1;
      for (const hit of hits) hit.used = true;
    } else rektionUnmatched.push(pair);
  }
  rows.push(
    row('rektion', 'Rektion · vocabulary governing a preposition / with a Muster entry', rektion),
  );
  // A Muster entry is also matched the other way: one the vocabulary cannot account for is an
  // entry on a word the course does not teach, or a head spelled differently from the deck.
  const vocabKeys = pairs.map((p) => ({ head: headLemma(p.de), prepositions: p.prepositions }));
  const musterUnmatched = parsed
    .filter(
      (p) =>
        p.prepositions.length > 0 &&
        !vocabKeys.some(
          (k) => k.head === p.head && k.prepositions.some((prep) => p.prepositions.includes(prep)),
        ),
    )
    .map((p) => ({ id: p.entry.id, de: p.entry.de, level: p.entry.level as Level }));
  const musterCaseOnly = parsed
    .filter((p) => p.prepositions.length === 0)
    .map((p) => ({ id: p.entry.id, de: p.entry.de, level: p.entry.level as Level }));

  // --- Redemittel ---------------------------------------------------------
  const used = new Set<string>();
  let withoutHandlung = 0;
  for (const deck of input.muster)
    if (deck.kind === 'redemittel')
      for (const e of deck.entries) {
        if (e.handlung) used.add(e.handlung);
        else withoutHandlung += 1;
      }
  const known = new Set(input.handlungen.map((h) => h.key));
  const handlung = emptyLevels(() => ({ n: 0, d: 0 }));
  const handlungenMissing: HandlungInput[] = [];
  for (const h of input.handlungen) {
    handlung[h.level].d += 1;
    if (used.has(h.key)) handlung[h.level].n += 1;
    else handlungenMissing.push(h);
  }
  rows.push(row('redemittel', 'Redemittel · Handlungen realised / in the DTZ list', handlung));

  // --- Counts per kind and level -----------------------------------------
  const musterEntries = Object.fromEntries(
    MUSTER_KINDS.map((k) => [k, emptyLevels(() => 0)]),
  ) as Record<MusterKind, Record<Level, number>>;
  const kollokationFrames = emptyLevels(() => 0);
  for (const deck of input.muster)
    for (const e of deck.entries) {
      musterEntries[deck.kind][e.level as Level] += 1;
      if (deck.kind === 'kollokation') kollokationFrames[e.level as Level] += e.frames.length;
    }
  for (const kind of MUSTER_KINDS)
    rows.push(
      row(
        `muster-${kind}`,
        `Muster entries · ${kind}${NO_DENOMINATOR.has(kind) ? ' (no denominator exists)' : ''}`,
        Object.fromEntries(LEVELS.map((l) => [l, { n: musterEntries[kind][l] }])) as Record<
          Level,
          Cell
        >,
      ),
    );
  rows.push(
    row(
      'kollokation-frames',
      'Kollokation frames',
      Object.fromEntries(LEVELS.map((l) => [l, { n: kollokationFrames[l] }])) as Record<
        Level,
        Cell
      >,
    ),
  );

  return {
    levels: LEVELS,
    rows,
    musterEntries,
    kollokationFrames,
    rektionUnmatched,
    musterUnmatched,
    musterCaseOnly,
    handlungenMissing,
    handlungenUnknown: [...used].filter((k) => !known.has(k)).sort(),
    redemittelWithoutHandlung: withoutHandlung,
  };
}

/** Every Handlung of every `data/handlungslisten/` source, once per key, at its own level. */
export function loadHandlungen(root = repoRoot()): HandlungInput[] {
  const seen = new Map<string, HandlungInput>();
  for (const source of loadAnchorSources('handlung', root))
    for (const section of source.sections)
      for (const entry of section.entries)
        if (!seen.has(entry.key))
          seen.set(entry.key, { key: entry.key, level: entry.level, de: entry.de });
  return [...seen.values()];
}

export function musterCoverage(
  hasFormenCard: CoverageInput['hasFormenCard'],
  root = repoRoot(),
): CoverageReport {
  const graph = contentGraph(root);
  return computeCoverage({
    vocab: [...graph.vocab.values()].map((d) => ({
      id: d.id,
      level: d.data.level,
      entries: d.data.entries ?? [],
    })),
    muster: [...graph.muster.values()].map((d) => ({
      id: d.id,
      kind: d.data.kind,
      entries: d.data.entries ?? [],
    })),
    handlungen: loadHandlungen(root),
    hasFormenCard,
  });
}
