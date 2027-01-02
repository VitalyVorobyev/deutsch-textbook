/**
 * The order in which new pattern cards (Formen and Muster) are introduced
 * (docs/adrs/0030-new-pattern-cards-follow-weak-focuses.md).
 *
 * A pattern card writes no attempt (ADR 0029), so it has no `focus` tag in the evidence sense. What
 * it does carry is a *shape* — which part of its kind it trains — and `PATTERN_FOCUS` names, per
 * shape, the focus tags whose weakness the card practises. Umformung, Deklination and
 * Präposition cards are the exception to the table: what they train cannot be read off a citation
 * form, so the entry names the tags itself (`CardRef.focus`). The weak focuses themselves come from the attempt
 * log (`weakFocuses`, src/lib/weakness.ts); this module only reads them, to order cards nobody has
 * started yet. A pattern grade still never reaches the attempt log, mastery or `weakFocuses`.
 *
 * Pure and deterministic for a given card list, card states, weak-focus list and day.
 */
import { LEVELS, type Level } from '@da/schema';
import type { CardRef } from './srs';
import type { StoredCard } from './store';
import { localDateString } from './local-date';

/**
 * Pattern shape → the registered focus tags (packages/content/src/focus-tags.ts) whose weakness
 * pulls a card of that shape forward. A card may have several shapes (a reflexive frame with
 * *für* is a verb frame, a reflexive frame and an accusative preposition at once); its tags are
 * the union. A shape with no tag gets no pull and keeps its kind's place in the rotation.
 */
export const PATTERN_FOCUS = {
  // A noun's Formen card asks the plural *with its article*, and the article is always *die*. No
  // registered tag names plural formation itself, so only the article half can pull.
  formenPlural: ['plural-artikel'],
  // A strong or mixed verb's Formen card asks er/sie Präsens, Präteritum and Perfekt: the
  // Präsens with its stem change (`verb-endungen` includes *er spricht*), the strong or mixed
  // Präteritum (`praeteritum-vollverben`: *ging*, not *gehte*), and the Perfekt with its own
  // participle and auxiliary, both graded (`partizip2-form`, `haben-sein`).
  formenVerb: ['praeteritum-vollverben', 'partizip2-form', 'haben-sein', 'verb-endungen'],
  // A Rektion frame up to A2: which preposition the word governs, and the case fixed inside the
  // chunk (`verb-kasus` covers *warten auf* + Akk). The citation does not mark the part of speech,
  // so the five adjective frames (*stolz auf*) are classed here with the verbs; they ask the same
  // preposition and case.
  rektionVerb: ['verb-praeposition', 'verb-kasus'],
  // The same at B1, where the frame inventory and the case each preposition brings is its own tag.
  // The notes on these cards say what the preposition means there, so the tag for choosing it by
  // meaning (`praeposition-bedeutung`: *kämpfen um* / *für* / *gegen*) pulls them too, and so does the tag for
  // choosing the case by its idea (`kasus-bedeutung`: *an jemanden denken* / *an etwas arbeiten*).
  rektionVerbB1: [
    'verb-praeposition-b1',
    'praeposition-bedeutung',
    'kasus-bedeutung',
    'verb-kasus',
  ],
  // A reflexive frame (*sich freuen auf*) is learned as one item with its *sich*.
  rektionReflexiv: ['reflexiv-praeposition'],
  // A bare-case object in the accusative (*jemanden fragen*): the case is the whole question.
  rektionKasus: ['verb-kasus', 'kasus-bedeutung'],
  // A bare dative object (*jemandem helfen*): the case, and membership of the dative verb list.
  rektionDativ: ['verb-kasus', 'verben-mit-dativ', 'kasus-bedeutung'],
  // A noun frame (*Angst vor*): the preposition a noun brings.
  rektionNomen: ['nomen-praeposition'],
  // A frame whose preposition always takes the accusative: the gap is graded with its case.
  praepositionAkk: ['akkusativ-praepositionen'],
  // A frame whose preposition always takes the dative: likewise.
  praepositionDat: ['dativ-praepositionen'],
  // A Kollokation entry is a fixed noun–verb pair (*eine Frage stellen*, *zur Verfügung stehen*).
  kollokation: ['nomen-verb-verbindung'],
  // A Redemittel entry is a whole phrase for a speech act. A few are polite Konjunktiv chunks,
  // but no tag names what the kind as a whole trains, so it gets no pull.
  redemittel: [],
  // An Umformung entry rewrites a sentence with one connector. Which connector is the entry's
  // own, so the shape names no tag: the pull is the entry's authored `focus` list (`patternFoci`).
  umformung: [],
  // Likewise a Deklination entry (which case and which article row) and a Präposition entry (which
  // use of the preposition): their entries name the tags.
  deklination: [],
  praeposition: [],
} as const satisfies Record<string, readonly string[]>;

export type PatternShape = keyof typeof PATTERN_FOCUS;

/**
 * The eight kinds the fresh order rotates over. Formen splits in two here because a plural and a
 * verb's principal parts are different competences with different tags, and the plurals (several
 * times the verbs in number) would otherwise set the pace for both.
 */
export const PATTERN_KINDS = [
  'plural',
  'verb',
  'rektion',
  'kollokation',
  'redemittel',
  'umformung',
  'deklination',
  'praeposition',
] as const;
export type PatternKind = (typeof PATTERN_KINDS)[number];

/**
 * A kind with eligible cards that has introduced nothing for this many days takes one of the
 * day's first slots, whatever the weak focuses say — the floor that keeps a kind no weak focus
 * pulls from waiting forever. With eight kinds and the default daily ration of five, a kind waits
 * three days, or four when more kinds fall due on one day than the day has slots: when one kind is
 * pulled, the other seven claim seven of the fifteen slots of three days and leave it about half.
 * A heuristic, not a measured optimum.
 */
export const PATTERN_KIND_FLOOR_DAYS = 3;

const AKK_PREPOSITIONS = new Set(['für', 'um', 'gegen', 'ohne', 'durch']);
const DAT_PREPOSITIONS = new Set(['aus', 'bei', 'mit', 'nach', 'seit', 'von', 'zu', 'gegenüber']);
const TWO_WAY_PREPOSITIONS = new Set([
  'an',
  'auf',
  'hinter',
  'in',
  'neben',
  'über',
  'unter',
  'vor',
  'zwischen',
]);
const isPreposition = (word: string) =>
  AKK_PREPOSITIONS.has(word) || DAT_PREPOSITIONS.has(word) || TWO_WAY_PREPOSITIONS.has(word);

/**
 * The shapes of a Rektion entry, read off its citation form (`warten auf + Akk`,
 * `sich bewerben um + Akk, bei + Dat`, `helfen + Dat`, `Angst vor + Dat`): every `<word> + <case>`
 * segment names either a preposition or, for a bare object, the verb itself.
 */
export function rektionShapes(citation: string, level: string): PatternShape[] {
  const shapes = new Set<PatternShape>();
  const reflexive = citation.startsWith('sich ');
  const head = citation.replace(/^sich /, '');
  const noun = head[0] !== undefined && head[0] !== head[0].toLowerCase();
  for (const [, word, kase] of citation.matchAll(/(\S+)\s*\+\s*(Akk|Dat|Gen)/g)) {
    if (!isPreposition(word!)) {
      shapes.add(kase === 'Dat' ? 'rektionDativ' : 'rektionKasus');
      continue;
    }
    if (noun) shapes.add('rektionNomen');
    else shapes.add(level === 'A1' || level === 'A2' ? 'rektionVerb' : 'rektionVerbB1');
    if (reflexive) shapes.add('rektionReflexiv');
    if (AKK_PREPOSITIONS.has(word!)) shapes.add('praepositionAkk');
    if (DAT_PREPOSITIONS.has(word!)) shapes.add('praepositionDat');
  }
  return [...shapes];
}

/** The pattern kind of a card, from its direction, its shapes and its Muster kind. */
export function patternKind(card: Pick<CardRef, 'dir' | 'shapes' | 'muster'>): PatternKind {
  if (card.dir === 'muster' && card.muster) return card.muster.kind;
  return card.shapes?.includes('formenVerb') ? 'verb' : 'plural';
}

/** The focus tags a card practises: the union over its shapes, and the tags its entry names. */
export function patternFoci(card: Pick<CardRef, 'shapes' | 'focus'>): string[] {
  return [
    ...new Set([
      ...(card.shapes ?? []).flatMap((shape) => PATTERN_FOCUS[shape]),
      ...(card.focus ?? []),
    ]),
  ];
}

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

/**
 * Fresh pattern cards in the order they are introduced.
 *
 * - **Within a kind**: cards that practise a weak focus first (worst focus first), then lower
 *   level, then the kind's own order — a Muster file's order, or for Formen the word whose
 *   production card was introduced longest ago (it has had the most practice).
 * - **Across kinds**: first one card from every kind on the floor (`PATTERN_KIND_FLOOR_DAYS`), the
 *   one waiting longest first; then the cards that practise a weak focus, their kinds taking turns,
 *   the worst focus first; then every remaining card by rotation, the kind with the fewest cards
 *   ever started first (ties in `PATTERN_KINDS` order). A kind a weak focus pulls is never on the
 *   floor: it is served anyway.
 *
 * `fresh` holds only cards already past every gate (deck and level gates, a Formen card's graded
 * production card), so the order never decides *whether* a card may be dealt. `all` is every
 * pattern card the queue was planned from: it names the kind of a stored id. `weak` is the weak
 * focus list worst-first (`weakFocuses(...).map(f => f.focus)`).
 */
export function orderPatternFresh<C extends CardRef>(
  fresh: readonly C[],
  all: readonly CardRef[],
  states: Readonly<Record<string, StoredCard>>,
  weak: readonly string[],
  now: Date = new Date(),
): C[] {
  const weakRank = new Map(weak.map((focus, i) => [focus, i]));
  const cardWeakRank = (card: CardRef) =>
    Math.min(Infinity, ...patternFoci(card).map((f) => weakRank.get(f) ?? Infinity));
  const levelRank = (card: CardRef) =>
    card.muster ? LEVELS.indexOf(card.muster.level as Level) : -1;
  const producedSince = (card: CardRef) =>
    states[`${card.deckId}::${card.de}::x-de`]?.introducedAt ?? '';

  const groups = new Map<PatternKind, C[]>(PATTERN_KINDS.map((kind) => [kind, []]));
  for (const card of fresh) groups.get(patternKind(card))!.push(card);
  for (const cards of groups.values()) {
    cards.sort(
      (a, b) =>
        cardWeakRank(a) - cardWeakRank(b) ||
        levelRank(a) - levelRank(b) ||
        (a.muster && b.muster
          ? a.deckId.localeCompare(b.deckId) || a.muster.order - b.muster.order
          : producedSince(a).localeCompare(producedSince(b)) ||
            a.deckId.localeCompare(b.deckId) ||
            a.de.localeCompare(b.de)),
    );
  }

  // What each kind has started, and the last day it introduced a card.
  const kindOf = new Map(all.map((card) => [card.id, patternKind(card)]));
  const started = new Map<PatternKind, number>();
  const lastIntroduced = new Map<PatternKind, string>();
  for (const [id, state] of Object.entries(states)) {
    const kind = kindOf.get(id);
    if (!kind) continue;
    started.set(kind, (started.get(kind) ?? 0) + 1);
    // A state without a date counts as started long ago: it never holds a kind off the floor.
    const date = state.introducedAt ?? '';
    if (date > (lastIntroduced.get(kind) ?? '')) lastIntroduced.set(kind, date);
  }

  const present = PATTERN_KINDS.filter((kind) => groups.get(kind)!.length > 0);
  const rotation = [...present].sort((a, b) => (started.get(a) ?? 0) - (started.get(b) ?? 0));
  const pullOf = (kind: PatternKind) => Math.min(...groups.get(kind)!.map(cardWeakRank));
  const pulled = present
    .filter((kind) => Number.isFinite(pullOf(kind)))
    .sort((a, b) => pullOf(a) - pullOf(b) || rotation.indexOf(a) - rotation.indexOf(b));
  const today = dayNumber(localDateString(now));
  const waited = (kind: PatternKind) => {
    const last = lastIntroduced.get(kind);
    return last ? today - dayNumber(last) : Infinity;
  };
  const floor = present
    .filter((kind) => !pulled.includes(kind) && waited(kind) >= PATTERN_KIND_FLOOR_DAYS)
    .sort((a, b) => waited(b) - waited(a) || rotation.indexOf(a) - rotation.indexOf(b));

  const queues = new Map(present.map((kind) => [kind, [...groups.get(kind)!]]));
  const out: C[] = [];
  // Take the head of a kind's queue, if there is one and it passes `only`.
  const take = (kind: PatternKind, only: (card: C) => boolean = () => true) => {
    const queue = queues.get(kind)!;
    if (queue.length === 0 || !only(queue[0]!)) return false;
    out.push(queue.shift()!);
    return true;
  };
  const roundRobin = (kinds: readonly PatternKind[], only?: (card: C) => boolean) => {
    for (let any = true; any;) {
      any = false;
      for (const kind of kinds) any = take(kind, only) || any;
    }
  };
  for (const kind of floor) take(kind);
  // A pull reaches the cards that practise a weak focus — each pulled kind sorted them to its
  // head — and no further: the rest of the kind goes back into the rotation.
  roundRobin(pulled, (card) => Number.isFinite(cardWeakRank(card)));
  roundRobin(rotation);
  return out;
}
