/**
 * The Muster decks read as reference pages (`/referenz/rektion`, `/redemittel`, `/kollokationen`).
 *
 * The decks are card data: each entry is a citation form, a gloss and two or three sentence
 * frames with one `___`. The reference pages render the same entries, so the lookup a learner
 * reaches for mid-exercise and the card that drills it can never disagree. Everything here is
 * pure over plain inputs — no content collection, no DOM — so the pages derive their groups at
 * build time; the filter script imports only `./search-key`.
 */
import { MUSTER_GAP } from '@da/schema';
import { searchKey } from './search-key';

export { matchesQuery, searchKey } from './search-key';

// ---------------------------------------------------------------------------
// Frames
// ---------------------------------------------------------------------------

/** A frame with its gap filled, split so the page can mark the filled part. */
export interface FilledFrame {
  before: string;
  filled: string;
  after: string;
}

/**
 * Where a gap opens a sentence: at the very start, or after a sentence end — optionally across a
 * closing quote, a dialogue dash or an opening quote (`… spät. — ___.`, `Er sagt: „___`).
 */
const SENTENCE_START = /(?:^|[.!?…]["“”»«]?\s+(?:[—–]\s+)?|^[—–]\s+|:\s*)["„»«(]?$/u;
/** A colon opens a sentence only before direct speech, so a bare `: ___` is not one. */
const AFTER_COLON_ONLY = /:\s*$/u;

/** Whether a gap preceded by `before` stands at the start of a sentence. */
export function opensSentence(before: string): boolean {
  return SENTENCE_START.test(before) && !AFTER_COLON_ONLY.test(before);
}

/**
 * The frame's sentence with `answer` in its gap. A filling that opens a sentence gets a capital
 * (*Aufs Wochenende freue ich mich*), because the card stores the filling as it is typed inside a
 * sentence and the page prints the whole sentence.
 */
export function fillFrame(frame: { de: string; answer: string }): FilledFrame {
  const at = frame.de.indexOf(MUSTER_GAP);
  if (at < 0) return { before: frame.de, filled: '', after: '' };
  const before = frame.de.slice(0, at);
  const after = frame.de.slice(at + MUSTER_GAP.length);
  const answer = frame.answer;
  const filled = opensSentence(before)
    ? answer.charAt(0).toLocaleUpperCase('de') + answer.slice(1)
    : answer;
  return { before, filled, after };
}

export const filledText = ({ before, filled, after }: FilledFrame): string =>
  before + filled + after;

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

/** An ASCII anchor id for a German label: `über + Akk` → `ueber-akk`. */
export function anchorId(label: string): string {
  return label
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// ---------------------------------------------------------------------------
// Rektion
// ---------------------------------------------------------------------------

export type GovernedCase = 'Akk' | 'Dat' | 'Gen';

export const CASE_NAMES: Record<GovernedCase, string> = {
  Akk: 'Akkusativ',
  Dat: 'Dativ',
  Gen: 'Genitiv',
};

/** One governed slot: a preposition with its case, or a bare case (`helfen + Dat`). */
export interface Slot {
  prep?: string;
  case: GovernedCase;
}

/** The prepositions a government can name (`warten auf + Akk`, `stolz auf + Akk`). */
const PREPOSITIONS = new Set([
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
]);

/** A word directly before `+ Akk/Dat/Gen`: a preposition, or the head of a bare-case government. */
const SLOT = /(\p{L}+)\s*\+\s*(Akk|Dat|Gen)\b/gu;

/**
 * A citation form split into its head and its slots: `sich bewerben um + Akk, bei + Dat` →
 * head `sich bewerben`, slots `um + Akk`, `bei + Dat`; `helfen + Dat` → head `helfen`, one slot
 * with no preposition. The head keeps `sich`: it is part of what the learner looks up.
 */
export function parseGovernment(de: string): { head: string; slots: Slot[] } {
  const slots: Slot[] = [];
  let headEnd: number | undefined;
  for (const match of de.matchAll(SLOT)) {
    const word = match[1];
    const isPrep = PREPOSITIONS.has(word);
    headEnd ??= match.index + (isPrep ? 0 : word.length);
    slots.push({ ...(isPrep ? { prep: word } : {}), case: match[2] as GovernedCase });
  }
  const head = (headEnd === undefined ? de : de.slice(0, headEnd)).replace(/[,\s]+$/u, '').trim();
  return { head, slots };
}

/** The head without reflexive `sich`, for sorting and for the part-of-speech lookup. */
export const headLemma = (head: string): string => head.replace(/^sich\s+/u, '');

export type RektionKind = 'verb' | 'adj' | 'noun';

/**
 * Which list an entry belongs in. A capitalised head is a noun; otherwise the vocabulary decides
 * (`posOf`), and a head the vocabulary does not know is taken as a verb — the deck is mostly
 * verbs, and a misfiled adjective still sits under its preposition.
 */
export function rektionKind(
  head: string,
  posOf: (lemma: string) => string | undefined,
): RektionKind {
  const lemma = headLemma(head);
  if (/^\p{Lu}/u.test(lemma)) return 'noun';
  return posOf(lemma) === 'adj' ? 'adj' : 'verb';
}

export interface RektionGroup<E> {
  /** anchor id, unique on the page */
  id: string;
  /** `auf + Akk`, or `+ Dativ` for a bare case */
  label: string;
  prep?: string;
  case: GovernedCase;
  entries: E[];
}

export interface RektionSections<E> {
  /** verbs, one group per preposition + case; an entry with two slots sits in both */
  prepositional: RektionGroup<E>[];
  /** verbs governing a bare case, one group per case */
  bareCase: RektionGroup<E>[];
  adjectives: E[];
  nouns: E[];
}

const collator = new Intl.Collator('de');
const CASE_ORDER: GovernedCase[] = ['Akk', 'Dat', 'Gen'];

/** Groups a Rektion deck's entries for the lookup page. */
export function groupRektion<E extends { de: string }>(
  entries: readonly E[],
  posOf: (lemma: string) => string | undefined,
): RektionSections<E> {
  const prepositional = new Map<string, RektionGroup<E>>();
  const bareCase = new Map<string, RektionGroup<E>>();
  const adjectives: E[] = [];
  const nouns: E[] = [];
  for (const entry of entries) {
    const { head, slots } = parseGovernment(entry.de);
    const kind = rektionKind(head, posOf);
    if (kind === 'adj') adjectives.push(entry);
    else if (kind === 'noun') nouns.push(entry);
    else
      for (const slot of slots) {
        const label = slot.prep ? `${slot.prep} + ${slot.case}` : `+ ${CASE_NAMES[slot.case]}`;
        const into = slot.prep ? prepositional : bareCase;
        const group = into.get(label) ?? {
          id: anchorId(slot.prep ? label : `kasus ${slot.case}`),
          label,
          ...(slot.prep ? { prep: slot.prep } : {}),
          case: slot.case,
          entries: [],
        };
        if (!group.entries.includes(entry)) group.entries.push(entry);
        into.set(label, group);
      }
  }
  const byLemma = (a: E, b: E) =>
    collator.compare(headLemma(parseGovernment(a.de).head), headLemma(parseGovernment(b.de).head));
  const byGroup = (a: RektionGroup<E>, b: RektionGroup<E>) =>
    collator.compare(a.prep ?? '', b.prep ?? '') ||
    CASE_ORDER.indexOf(a.case) - CASE_ORDER.indexOf(b.case);
  const finish = (groups: Map<string, RektionGroup<E>>) =>
    [...groups.values()]
      .sort(byGroup)
      .map((g) => ({ ...g, entries: [...g.entries].sort(byLemma) }));
  return {
    prepositional: finish(prepositional),
    // Dativ first: it is the short, memorised list; Akkusativ is the default it departs from.
    bareCase: finish(bareCase).sort(
      (a, b) => (a.case === 'Dat' ? -1 : 0) - (b.case === 'Dat' ? -1 : 0),
    ),
    adjectives: [...adjectives].sort(byLemma),
    nouns: [...nouns].sort(byLemma),
  };
}

/** A fused preposition and article, read back as its preposition: `beim` → `bei`. */
const FUSED: Record<string, string> = {
  am: 'an',
  ans: 'an',
  aufs: 'auf',
  beim: 'bei',
  fürs: 'für',
  im: 'in',
  ins: 'in',
  übers: 'über',
  ums: 'um',
  vom: 'von',
  vors: 'vor',
  zum: 'zu',
  zur: 'zu',
};

/** The preposition a filling begins with, if any: `aufs` → `auf`, `über die` → `über`. */
export function leadingPreposition(answer: string): string {
  const first = answer.trim().split(/\s+/u)[0]?.toLowerCase() ?? '';
  return FUSED[first] ?? first;
}

/**
 * The frame to show for an entry: under a preposition's group, the first frame whose filling
 * uses that preposition (so *sich bewerben um …, bei …* shows a *bei* sentence under *bei*);
 * otherwise the entry's first frame.
 */
export function frameFor<F extends { answer: string }>(frames: readonly F[], prep?: string): F {
  if (prep) {
    const match = frames.find((f) => leadingPreposition(f.answer) === prep);
    if (match) return match;
  }
  return frames[0];
}

// ---------------------------------------------------------------------------
// Redemittel
// ---------------------------------------------------------------------------

export interface HandlungSection {
  id: string;
  de: string;
  entries: { key: string; de: string }[];
}

export interface RedemittelGroup<E> {
  id: string;
  de: string;
  handlungen: { key: string; de: string; entries: E[] }[];
}

/**
 * Redemittel grouped the way the Handlungen list is: its Bereiche in source order, each with the
 * Handlungen some entry realises, each with its entries in deck order. Empty Handlungen and
 * Bereiche are dropped; entries naming no Handlung (or one the list lacks) come back apart.
 */
export function groupRedemittel<E extends { handlung?: string }>(
  entries: readonly E[],
  sections: readonly HandlungSection[],
): { groups: RedemittelGroup<E>[]; unassigned: E[] } {
  const byKey = new Map<string, E[]>();
  for (const entry of entries)
    if (entry.handlung) byKey.set(entry.handlung, [...(byKey.get(entry.handlung) ?? []), entry]);
  const placed = new Set<E>();
  const seenKeys = new Set<string>();
  const groups: RedemittelGroup<E>[] = [];
  for (const section of sections) {
    const handlungen = section.entries
      .filter((h) => !seenKeys.has(h.key) && byKey.has(h.key))
      .map((h) => {
        seenKeys.add(h.key);
        const list = byKey.get(h.key) ?? [];
        list.forEach((e) => placed.add(e));
        return { key: h.key, de: h.de, entries: list };
      });
    if (handlungen.length) groups.push({ id: section.id, de: section.de, handlungen });
  }
  return { groups, unassigned: entries.filter((e) => !placed.has(e)) };
}

// ---------------------------------------------------------------------------
// Kollokationen
// ---------------------------------------------------------------------------

/**
 * The noun a collocation is looked up by: its last capitalised word, so *Erste Hilfe leisten*
 * files under *Hilfe* and *jemanden um Hilfe bitten* beside it.
 */
export function headNoun(de: string): string {
  const nouns = de.match(/\p{Lu}[\p{L}-]*/gu);
  return nouns ? nouns[nouns.length - 1] : de;
}

export interface NounGroup<E> {
  id: string;
  noun: string;
  entries: E[];
}

/** Collocations grouped by head noun, alphabetically; entries keep their deck order within. */
export function groupByHeadNoun<E extends { de: string }>(entries: readonly E[]): NounGroup<E>[] {
  const groups = new Map<string, E[]>();
  for (const entry of entries) {
    const noun = headNoun(entry.de);
    groups.set(noun, [...(groups.get(noun) ?? []), entry]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => collator.compare(a, b))
    .map(([noun, list]) => ({ id: anchorId(noun), noun, entries: list }));
}

/** The first letter of each group, once, with the group a letter chip jumps to. */
export function letterIndex<G extends { id: string; noun: string }>(
  groups: readonly G[],
): { letter: string; id: string }[] {
  const out: { letter: string; id: string }[] = [];
  for (const g of groups) {
    const letter = searchKey(g.noun.charAt(0)).toUpperCase();
    if (!out.some((o) => o.letter === letter)) out.push({ letter, id: g.id });
  }
  return out;
}
