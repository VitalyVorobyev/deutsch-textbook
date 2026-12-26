/** FSRS scheduling and deck building. */
import { createEmptyCard, fsrs, type Card, type Grade } from 'ts-fsrs';
import type { MusterFile, MusterKind, VocabEntry, WordField, Wortnetz } from '@da/schema';
import { shownHeadword } from '@da/schema/headword';
import { shuffle } from './shuffle';
import { localDateString } from './local-date';
import type { StoredCard } from './store';
import { rektionShapes, type PatternShape } from './pattern-pacing';
import type { StringKey } from './strings';

export { Rating } from 'ts-fsrs';
export type { Grade };

export const scheduler = fsrs({ enable_fuzz: true });

// ---------------------------------------------------------------------------
// Card identity & deck building
// ---------------------------------------------------------------------------

/** The two vocabulary directions: recognition (DE→meaning) and production (meaning→DE). */
export type VocabDirection = 'de-x' | 'x-de';

/**
 * Every card direction. `formen` is the Formen card — a word's forms (a noun's plural; a
 * strong or mixed verb's Präsens, Präteritum and Perfekt) typed from its headword. `muster` is
 * the Muster card — an authored pattern (`MUSTER_KINDS`) typed into the gap of a sentence frame. Both are *pattern* cards, a second family beside vocabulary
 * (docs/adrs/0029-pattern-cards-are-a-second-card-family.md).
 */
export type Direction = VocabDirection | 'formen' | 'muster';

/** The pattern directions, by which a stored card id's suffix names its family. */
const PATTERN_DIRECTIONS: ReadonlySet<Direction> = new Set(['formen', 'muster']);

/**
 * Which queue a card belongs to. Vocabulary queues never deal a pattern card and pattern cards
 * never spend the vocabulary new-card ration (`planReview`, src/lib/decks.ts).
 */
export type CardFamily = 'vocab' | 'pattern';

export function directionFamily(dir: Direction): CardFamily {
  return PATTERN_DIRECTIONS.has(dir) ? 'pattern' : 'vocab';
}

/** The family of a stored card id, for code that holds state keys but no built card. */
export function cardIdFamily(id: string): CardFamily {
  return PATTERN_DIRECTIONS.has(id.slice(id.lastIndexOf('::') + 2) as Direction)
    ? 'pattern'
    : 'vocab';
}

/** Stable card id: vocab file id + German headword + direction.
    Renaming a headword resets that card's history — see CLAUDE.md. */
export function cardId(deckId: string, de: string, dir: Direction): string {
  return `${deckId}::${de}::${dir}`;
}

/**
 * One typed part of a Formen card. `answer` is graded with the typed-card rules
 * (`checkFormen`, src/lib/typing.ts); `accept` holds other correct answers.
 */
export interface FormenPart {
  key: 'plural' | 'praesens' | 'praeteritum' | 'perfekt';
  answer: string;
  accept?: string[];
}

/**
 * What queue planning reads of a Muster card besides its identity: the fresh order rotates
 * across `kind`, lower `level` first, `order` (the entry's place in its file) within a level,
 * and the level gate reads `level` (`planReview`, src/lib/decks.ts).
 */
export interface MusterRank {
  kind: MusterKind;
  level: string;
  order: number;
}

/** One sentence frame of a Muster card: the German with its one `___`, and its meaning. */
export interface MusterFrame {
  /** Umformung: the source German the learner rewrites; Deklination: the phrase in the nominative.
      Shown above the frame. */
  from?: string;
  de: string;
  answer: string;
  accept?: string[];
  en: string;
  ru: string;
  uk?: string;
}

/** A Muster card's content (`buildMusterDeck`): the frames it rotates through and its answer side. */
export interface MusterCardData extends MusterRank {
  /** the citation form (`teilnehmen an + Dat`) — answer side only */
  citation: string;
  frames: MusterFrame[];
}

/** Everything a flashcard needs at review time, serializable as island props. */
export interface CardDef {
  id: string;
  deckId: string;
  dir: Direction;
  de: string;
  en: string;
  /** Compact EN half for a dual-language meaning side; full `en` remains standalone. */
  enCompact?: string;
  ru: string;
  /** Optional Ukrainian gloss (translation waves) — display-only, like en/ru.
      Never part of card identity: cardId() keys on deckId + de + dir alone,
      and stored state (StoredCard) holds FSRS fields only. */
  uk?: string;
  /** Lautschrift of the headword alone, bare — the UI adds the brackets */
  ipa?: string;
  /** display form with article/plural for nouns, aux+partizip for verbs */
  deDetail?: string;
  /** The headword as the learner reads it, present only where it differs from `de`:
      `sich gewöhnen` for the Wortliste key `gewöhnen` (`shownHeadword`, @da/schema/headword).
      Display and speech only — `de` stays the identity and the grading target. */
  deShown?: string;
  exampleDe: string;
  exampleEn: string;
  exampleRu: string;
  exampleUk?: string;
  pos: string;
  /** nouns only — the typed answer must include the matching article */
  gender?: 'm' | 'f' | 'n';
  /** other correct typed answers (reflexive `sich …`, an adjectival noun's other
      article forms) — see `accept` in schemas.ts */
  accept?: string[];
  /**
   * The entry's usage note, rendered on the ANSWER side only.
   *
   * It lives here because it had nowhere else to go: before this field a note
   * was visible in the Wortschatz table and nowhere on a card, so authors who
   * wanted a construction hint on a card inlined it into the `en`/`ru` gloss —
   * which is the question side of the x-de card. Eight entries ended up
   * printing their own answer in their own prompt (`gern` → "gladly; (verb +
   * gern) to like doing something"), and the learner typed `lieber`, reasoning
   * that a prompt showing `gern` could not be asking for `gern`. Giving the
   * note a home on the back removes the pressure that produced that.
   */
  note?: { en: string; ru: string; uk?: string; de?: string };
  /** Optional answer-side context; never changes the scheduled lexical target. */
  context?: LexicalContext[];
  /** Formen cards only: the parts the learner types, in order. */
  forms?: FormenPart[];
  /** Muster cards only: the frames and the answer side. `de` is then the entry's id, the key of
      its card id, and `en`/`ru`/`uk` are the citation form's gloss. */
  muster?: MusterCardData;
  /** Pattern cards only: which part of its kind the card trains, the key of the focus tags whose
      weakness orders it among fresh cards (`PATTERN_FOCUS`, src/lib/pattern-pacing.ts). Derived
      from the content at build time, never stored. */
  shapes?: readonly PatternShape[];
  /** Umformung, Deklination and Präposition cards only: the registered focus tags the entry names
      for itself, read beside `shapes` by the fresh order (`patternFoci`). */
  focus?: readonly string[];
}

export interface LexicalContext {
  type: 'collocation' | 'contrast' | 'meaning-contrast' | 'family' | 'formation' | 'register';
  /** Wortnetz relations only: what the explanation rests on */
  basis?: Wortnetz['relations'][number]['basis'];
  /** the related German word/phrase — content, not an explanation half */
  de: string;
  en: string;
  ru: string;
  uk?: string;
  /** the explanation's German-medium half (bilingualSchema `de`) — it cannot
      live on the `de` key, which the phrase above already occupies */
  explanationDe?: string;
  exampleDe?: string;
  exampleEn?: string;
  exampleRu?: string;
  exampleUk?: string;
}

export type LexicalContextMap = Record<string, LexicalContext[]>;
const lexicalKey = (deck: string, de: string) => `${deck}::${de}`;

export function wordFieldContexts(fields: WordField[]): LexicalContextMap {
  const contexts: LexicalContextMap = {};
  for (const field of fields) {
    for (const member of field.members) {
      if (member.kind !== 'card' || member.relations.length === 0) continue;
      contexts[lexicalKey(member.ref.deck, member.ref.de)] = member.relations.map((relation) => ({
        type: relation.type,
        de: relation.de,
        en: relation.explanation.en,
        ru: relation.explanation.ru,
        uk: relation.explanation.uk,
        explanationDe: relation.explanation.de,
        exampleDe: relation.example_de,
        exampleEn: relation.example?.en,
        exampleRu: relation.example?.ru,
        exampleUk: relation.example?.uk,
      }));
    }
  }
  return contexts;
}

/** The chip in front of a relation: how far the parts explain the word. A `mnemonic` basis outranks
    the type, because the learner must not take a memory aid for the reason. */
export function relationLabelKey(
  type: LexicalContext['type'],
  basis?: LexicalContext['basis'],
): StringKey {
  return basis === 'mnemonic' ? 'relation.mnemonic' : `relation.${type}`;
}

/** Cross-topic network relations shown on an existing card's answer side.
    Receptive members remain context only: this function never builds cards.
    A `family` or `formation` relation explains the word it leads *to*, so that card shows it as
    well, and first: a card face has room for two (`FlashcardSession`), and the learner who has
    just missed `abnehmen` needs the line about `abnehmen`. A contrast stays where it starts.
    `shown` (`shownHeadwordIndex`) prints a card target as the learner reads it —
    `sich gewöhnen`, not the key `gewöhnen`. */
export function wortnetzContexts(
  networks: Wortnetz[],
  shown: ReadonlyMap<string, string> = new Map(),
): LexicalContextMap {
  type Member = Wortnetz['members'][number];
  type Relation = Wortnetz['relations'][number];
  const explaining: LexicalContextMap = {};
  const starting: LexicalContextMap = {};
  const add = (into: LexicalContextMap, on: Member, other: Member, relation: Relation) => {
    if (on.kind !== 'card') return;
    (into[lexicalKey(on.ref.deck, on.ref.de)] ??= []).push({
      type: relation.type,
      basis: relation.basis,
      de:
        other.kind === 'card'
          ? (shown.get(lexicalKey(other.ref.deck, other.ref.de)) ?? other.ref.de)
          : other.de,
      en: relation.explanation.en,
      ru: relation.explanation.ru,
      uk: relation.explanation.uk,
      explanationDe: relation.explanation.de,
      exampleDe: other.example.de,
      exampleEn: other.example.en,
      exampleRu: other.example.ru,
      exampleUk: other.example.uk,
    });
  };
  for (const network of networks) {
    const members = new Map(network.members.map((member) => [member.id, member]));
    for (const relation of network.relations) {
      const source = members.get(relation.from);
      const target = members.get(relation.to);
      if (!source || !target) continue;
      add(starting, source, target, relation);
      if (relation.type === 'family' || relation.type === 'formation')
        add(explaining, target, source, relation);
    }
  }
  return mergeLexicalContexts(explaining, starting);
}

export function mergeLexicalContexts(...maps: LexicalContextMap[]): LexicalContextMap {
  const merged: LexicalContextMap = {};
  for (const map of maps) {
    for (const [key, entries] of Object.entries(map)) {
      (merged[key] ??= []).push(...entries);
    }
  }
  return merged;
}

function deDetail(e: VocabEntry): string | undefined {
  if (e.pos === 'noun' && e.plural) return `Plural: ${e.plural}`;
  if (e.pos === 'verb') {
    const parts: string[] = [];
    if (e.praesens_3sg) parts.push(`er/sie ${e.praesens_3sg}`);
    if (e.partizip2) parts.push(`${e.aux === 'sein' ? 'ist' : 'hat'} ${e.partizip2}`);
    if (e.valence) parts.push(e.valence);
    return parts.length ? parts.join(' · ') : undefined;
  }
  if (e.valence) return e.valence;
  return undefined;
}

/**
 * The typed parts of an entry's Formen card, or undefined when it gets none.
 *
 * A noun with a real plural (not `—`) asks for the plural with its article, as stored. A verb
 * asks for Präsens, Präteritum and Perfekt (er/sie), and only when `praeteritum` is authored —
 * which the schema requires of exactly the strong and mixed verbs (`needsPraeteritum`). A
 * regular weak verb gets no card: its forms follow from the rule, so there is nothing word-
 * specific to automatise. `haben/sein` takes either auxiliary. A form's second standard variant
 * (`forms_accept`) is accepted beside the main one, never shown as the answer.
 */
export function formenParts(e: VocabEntry): FormenPart[] | undefined {
  const alt = e.forms_accept ?? {};
  const part = (key: FormenPart['key'], answers: string[]): FormenPart =>
    answers.length > 1
      ? { key, answer: answers[0], accept: answers.slice(1) }
      : { key, answer: answers[0] };
  if (e.pos === 'noun') {
    return e.plural && e.plural !== '—'
      ? [part('plural', [e.plural, ...(alt.plural ?? [])])]
      : undefined;
  }
  if (e.pos !== 'verb' || !e.praeteritum || !e.praesens_3sg || !e.partizip2 || !e.aux) {
    return undefined;
  }
  // Every auxiliary the verb takes × every Partizip II it has; the main pair answers first.
  const auxes = e.aux === 'haben/sein' ? ['haben', 'sein'] : [e.aux, ...(alt.aux ?? [])];
  const perfekt = auxes.flatMap((aux) =>
    [e.partizip2!, ...(alt.partizip2 ?? [])].map((p2) => `${aux === 'sein' ? 'ist' : 'hat'} ${p2}`),
  );
  return [
    part('praesens', [e.praesens_3sg, ...(alt.praesens_3sg ?? [])]),
    part('praeteritum', [e.praeteritum, ...(alt.praeteritum ?? [])]),
    part('perfekt', perfekt),
  ];
}

export function buildDeck(
  deckId: string,
  entries: VocabEntry[],
  contexts: LexicalContextMap = {},
): CardDef[] {
  const cards: CardDef[] = [];
  for (const e of entries) {
    const shown = shownHeadword(e);
    const base = {
      deckId,
      de: e.de,
      deShown: shown === e.de ? undefined : shown,
      en: e.en,
      enCompact: e.en_compact,
      ru: e.ru,
      uk: e.uk,
      ipa: e.ipa,
      deDetail: deDetail(e),
      exampleDe: e.example_de,
      exampleEn: e.example_en,
      exampleRu: e.example_ru,
      exampleUk: e.example_uk,
      pos: e.pos,
      gender: e.pos === 'noun' ? e.gender : undefined,
      accept: e.accept?.length ? e.accept : undefined,
      note: e.note,
      context: contexts[lexicalKey(deckId, e.de)],
    };
    cards.push({ ...base, id: cardId(deckId, e.de, 'de-x'), dir: 'de-x' });
    // `cards: recognition` yields the DE→meaning card alone. Defaulted to `both` in the
    // schema, so every entry authored so far is untouched and no card id moves — see the
    // field's comment there for why retrofitting one would destroy SRS history.
    if (e.cards !== 'recognition') {
      cards.push({ ...base, id: cardId(deckId, e.de, 'x-de'), dir: 'x-de' });
      // Forms are layered on words the learner produces, so a recognition-only entry has no
      // Formen card either. The card carries what its two sides show and nothing else: the
      // `deDetail` line would print the answers, and `accept`, `note` and `context` belong
      // to the headword card.
      const forms = formenParts(e);
      if (forms) {
        cards.push({
          ...base,
          ipa: undefined,
          deDetail: undefined,
          accept: undefined,
          note: undefined,
          context: undefined,
          id: cardId(deckId, e.de, 'formen'),
          dir: 'formen',
          forms,
          shapes: [forms[0]!.key === 'plural' ? 'formenPlural' : 'formenVerb'],
        });
      }
    }
  }
  return cards;
}

/**
 * One Muster card per entry of a Muster deck (content/muster/<id>.yaml), production only, in the
 * pattern family. The card id is `<deck>::<entry id>::muster`: the entry's stable id stands where
 * a vocabulary card has its headword, so rewording the citation form or a frame keeps the
 * learner's history, and renaming the id resets it.
 */
export function buildMusterDeck(file: MusterFile): CardDef[] {
  return file.entries.map((entry, order) => ({
    id: cardId(file.id, entry.id, 'muster'),
    deckId: file.id,
    dir: 'muster',
    de: entry.id,
    en: entry.en,
    ru: entry.ru,
    uk: entry.uk,
    exampleDe: '',
    exampleEn: '',
    exampleRu: '',
    pos: file.kind,
    note: entry.note,
    shapes: file.kind === 'rektion' ? rektionShapes(entry.de, entry.level) : [file.kind],
    ...(entry.focus?.length ? { focus: entry.focus } : {}),
    muster: {
      kind: file.kind,
      level: entry.level,
      order,
      citation: entry.de,
      frames: entry.frames.map((frame) => ({
        ...(frame.from !== undefined ? { from: frame.from } : {}),
        de: frame.de,
        answer: frame.answer,
        ...(frame.accept?.length ? { accept: frame.accept } : {}),
        en: frame.en,
        ru: frame.ru,
        uk: frame.uk,
      })),
    },
  }));
}

/**
 * Which frame a Muster card shows: its review count modulo the frames, so each review moves to
 * the next sentence and no new field is stored. A card never graded shows its first frame. The
 * session pins the index a card was first shown with, so a retry after a miss repeats the same
 * frame (`FlashcardSession`).
 */
export function musterFrameIndex(
  stored: Pick<StoredCard, 'reps'> | undefined,
  frames: number,
): number {
  return frames > 0 ? (stored?.reps ?? 0) % frames : 0;
}

// ---------------------------------------------------------------------------
// FSRS state (de)serialization
// ---------------------------------------------------------------------------

export function serializeCard(card: Card): StoredCard {
  // ts-fsrs v5 still requires this compatibility field while deprecating its
  // public property ahead of v6. Isolate the adapter read from app code.
  const elapsedDays = (card as unknown as { elapsed_days: number }).elapsed_days;
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: elapsedDays,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review?.toISOString(),
  };
}

export function deserializeCard(stored: StoredCard): Card {
  return {
    due: new Date(stored.due),
    stability: stored.stability,
    difficulty: stored.difficulty,
    elapsed_days: stored.elapsed_days,
    scheduled_days: stored.scheduled_days,
    learning_steps: stored.learning_steps,
    reps: stored.reps,
    lapses: stored.lapses,
    state: stored.state as Card['state'],
    last_review: stored.last_review ? new Date(stored.last_review) : undefined,
  };
}

/**
 * Grade a card (existing state or fresh) and return its next stored state.
 *
 * `introducedAt` is stamped on the very first grade and never touched again — it
 * is what `introducedToday` counts, and it is the one thing about a card that FSRS
 * does not already tell us. It is stored rather than derived, which is against the
 * grain here (probe state is derived precisely so that `mergeSnapshot` has nothing
 * to merge), because the obvious derivations are all wrong:
 *   - `reps === 1 && last_review is today` misses a new card the learner failed —
 *     FlashcardSession re-queues an "Again" card inside the same session, so it
 *     reaches reps 2 on the day it was introduced. It undercounts, which lets *more*
 *     new cards through: exactly the wrong direction for a flood guard.
 *   - `elapsed_days === 0 && last_review is today` catches an *old* card that lapsed
 *     today, because ts-fsrs zeroes elapsed_days for any same-day regrade.
 * The cost of storing it is near nil: it lives inside the `cards` record that
 * `mergeSnapshot` already merges whole (`moreAdvancedCard` picks one card object),
 * so it adds no snapshot key and no merge rule. Absent on pre-existing cards, which
 * is correct — they were not introduced today.
 */
export function gradeCard(
  stored: StoredCard | undefined,
  grade: Grade,
  now = new Date(),
): StoredCard {
  const card = stored ? deserializeCard(stored) : createEmptyCard(now);
  const next = scheduler.next(card, now, grade);
  const out = serializeCard(next.card);

  // Only a card with no state at all is being introduced *now*. An existing card
  // whose `introducedAt` is absent predates the field, and must keep it absent:
  // stamping it would charge today's new-card budget for a card the learner first
  // met months ago, so a returning learner's first fifteen ordinary reviews would
  // silently eat the whole day's allowance. `stored?.introducedAt ?? today` reads
  // right and is exactly this bug.
  if (stored === undefined) out.introducedAt = localDateString(now);
  else if (stored.introducedAt !== undefined) out.introducedAt = stored.introducedAt;
  return out;
}

/**
 * Grade a card against the FRESHEST stored state, idempotently.
 *
 * The mutate half of the durable grading write (`gradeCardDurably`, write-journal.ts):
 * it runs inside `update('cards', …)`, so `prev` is whatever is in the store at commit
 * time — a cloud merge that landed mid-session is graded on top of, never overwritten
 * from a component's mount-time map. The `ts` guard is what makes N applications equal
 * to one: a timed retry whose first attempt lands late, or a journal replay of a write
 * that actually succeeded, sees `last_review >= ts` and returns `prev` unchanged —
 * without it, a retried grade would double-apply FSRS (reps +2 for one answer).
 */
export function applyGradeAt(prev: StoredCard | undefined, grade: Grade, ts: number): StoredCard {
  if (prev?.last_review && Date.parse(prev.last_review) >= ts) return prev;
  return gradeCard(prev, grade, new Date(ts));
}

/**
 * How many never-seen cards the learner has already been dealt today, across every
 * surface. `newLimit` alone cannot answer this: it caps a single *queue build*, and
 * `planReview` re-runs on every mount, so reloading the review page five times used
 * to introduce 75 new cards — a review debt FSRS would then faithfully deliver for
 * months. With the A2 Wortliste closed the fresh pool triples, which is what turns
 * that from a quirk into a trap.
 *
 * `family` counts one card family alone: each family has its own ration, so a pattern card
 * introduced today never spends the vocabulary budget, nor the reverse. Without it every
 * state counts (the Leben-in-Deutschland question states, which have no family).
 */
export function introducedToday(
  states: Record<string, StoredCard>,
  now = new Date(),
  family?: CardFamily,
): number {
  const today = localDateString(now);
  let n = 0;
  for (const [id, s] of Object.entries(states)) {
    if (s.introducedAt === today && (family === undefined || cardIdFamily(id) === family)) n++;
  }
  return n;
}

// ---------------------------------------------------------------------------
// Session queue
// ---------------------------------------------------------------------------

/**
 * What queue planning reads of a card: its identity, never its content. Planning is generic
 * over it so a surface that only counts (Heute's due tile) can plan from ids alone instead of
 * inlining every gloss and example of the corpus.
 */
export type CardRef = Pick<CardDef, 'id' | 'deckId' | 'de' | 'dir' | 'shapes' | 'focus'> & {
  /** a Muster card's kind, level and file order — its fresh order and level gate */
  muster?: MusterRank;
};

export interface QueueSplit<C extends CardRef = CardDef> {
  due: C[];
  fresh: C[];
}

/** Split a deck into due cards (have state, due <= now) and new cards (no state). */
export function splitQueue<C extends CardRef>(
  cards: readonly C[],
  states: Record<string, StoredCard>,
  now = new Date(),
): QueueSplit<C> {
  const due: C[] = [];
  const fresh: C[] = [];
  for (const c of cards) {
    const s = states[c.id];
    if (!s) fresh.push(c);
    else if (new Date(s.due) <= now) due.push(c);
  }
  return { due, fresh };
}

/**
 * Due ordering: most overdue first, then fragile/lapsed cards.
 *
 * Genuine ties are broken at random, not by card id. Sorting ties by id made
 * every session deal the same cards in the same sequence — and, because a
 * word's two card ids differ only in their direction suffix, it dealt both
 * directions of a word back to back. The learner then recognised an order
 * instead of recalling words. Array.sort is stable, so shuffling first is what
 * randomizes the ties while the overdue ranking above them stays exact.
 */
export function rankDueCards<C extends CardRef>(
  cards: readonly C[],
  states: Record<string, StoredCard>,
): C[] {
  return shuffle(cards).sort((a, b) => {
    const sa = states[a.id];
    const sb = states[b.id];
    const due = Date.parse(sa.due) - Date.parse(sb.due);
    if (due) return due;
    if (sa.stability !== sb.stability) return sa.stability - sb.stability;
    return sb.lapses - sa.lapses;
  });
}

/** The word a card asks about — its two directions share one. */
const wordKey = (card: CardRef): string => `${card.deckId}::${card.de}`;

/**
 * Pull the two directions of the same word apart.
 *
 * "Brot → bread" immediately followed by "bread → Brot" is not two retrievals:
 * the first card hands the learner the answer to the second, and the typed
 * production — the whole point of the x-de direction — becomes copying. Walk
 * the queue and take the first card whose word has not come up in the last
 * `gap` cards, keeping the ordering above it otherwise intact. A queue too
 * small to separate them (a two-card deck) takes the card anyway rather than
 * dropping it.
 */
export function spaceSiblings<C extends CardRef>(cards: readonly C[], gap = 4): C[] {
  const pool = [...cards];
  const waiting = new Map<string, number>();
  for (const card of pool) waiting.set(wordKey(card), (waiting.get(wordKey(card)) ?? 0) + 1);

  const out: C[] = [];
  while (pool.length > 0) {
    const recent = new Set(out.slice(-gap).map(wordKey));
    const free = pool.filter((card) => !recent.has(wordKey(card)));
    // Among the cards clear of the window, take the one whose word still has the
    // most cards waiting. Plain first-fit strands a word's last two cards at the
    // tail with nothing left to separate them; spending the doubled words early
    // is what keeps the queue solvable. Counts tie for every ordinary word, and
    // the reduce keeps the first — so the overdue/curriculum order above survives.
    const pick =
      free.length > 0
        ? free.reduce((best, card) =>
            (waiting.get(wordKey(card)) ?? 0) > (waiting.get(wordKey(best)) ?? 0) ? card : best,
          )
        : pool[0]!; // a deck too small to separate: keep the card rather than drop it

    waiting.set(wordKey(pick), (waiting.get(wordKey(pick)) ?? 1) - 1);
    pool.splice(pool.indexOf(pick), 1);
    out.push(pick);
  }
  return out;
}
