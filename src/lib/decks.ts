/** Which decks may feed never-graded flashcards into review (client-side — "opened" lives in IndexedDB). */
import { LEVELS, MUSTER_KINDS, type Level } from '@da/schema';
import type { TopicContext, TopicNode } from './mastery';
import {
  cardId,
  directionFamily,
  introducedToday,
  rankDueCards,
  spaceSiblings,
  splitQueue,
  type CardDef,
  type CardFamily,
  type CardRef,
} from './srs';
import { goalRoute, pathDone, recommendedForGoal, recommendedNext } from './mastery';
import { aboveReachedLevel, reachedLevel, type LevelDoor } from './level-gate';
import { DAILY_NEW_CARDS, PATTERN_DAILY_NEW_CARDS } from './daily-new-cards';
import { shuffle } from './shuffle';
import type { LearningGoal } from './store';

/**
 * Due cards are always reviewed, whatever their deck — this gates only fresh
 * (never-graded) cards. A deck's fresh cards are eligible when:
 *  - any owning topic (frontmatter `vocab`) is **opened**;
 *  - no topic owns the deck (kernwortschatz): ≥1 topic at the deck's level
 *    has been opened;
 *  - the learner already has ≥1 graded card in the deck — a deck in active
 *    use must not freeze because readAt tracking is newer than the profile.
 * The per-deck page stays ungated: studying a deck directly is an opt-in.
 *
 * Over all three sits the **level gate** (src/lib/level-gate.ts): a deck above the learner's
 * `reachedLevel` deals nothing fresh, whichever clause opened it. A topic page marks itself
 * read on mount, so a glance at a B2 page opened B2's deck, and its first graded card kept it
 * open for good. Its graded cards stay due: the gate touches fresh cards only. `level.doors`
 * defaults to none, which keeps every level after the first shut until a topic there is done.
 *
 * "Opened" means read **or placed**. A learner who passes the A1 entry test has `readAt`
 * on nothing, so under a readAt-only gate `openedLevels` came out empty and they were
 * dealt no fresh cards at any level — a placed-out learner would have had an empty review
 * queue forever. Widened identically on both branches, so no deck changes owner: this is
 * not the trap CLAUDE.md warns about, which is about listing an unowned Wortliste deck in
 * a topic's `vocab:` and thereby flipping *that deck's* gate.
 */
export function eligibleFreshCards<C extends CardRef>(
  fresh: readonly C[],
  spine: string[],
  nodes: TopicNode[],
  deckLevels: Record<string, string>,
  ctx: TopicContext,
  level: { doors: readonly LevelDoor[]; goal?: LearningGoal } = { doors: [] },
): C[] {
  const owners = new Map<string, TopicNode[]>();
  for (const n of nodes) {
    for (const v of n.vocabIds) owners.set(v, [...(owners.get(v) ?? []), n]);
  }
  // cardId is `<deckId>::<de>::<dir>`, so the deck is recoverable from the key
  const graded = new Set<string>();
  for (const [id, s] of Object.entries(ctx.cards)) {
    if (s.reps > 0) graded.add(id.slice(0, id.indexOf('::')));
  }
  const reached = reachedLevel({ spine, nodes, doors: level.doors, goal: level.goal }, ctx);
  const opened = (n: TopicNode) => {
    const state = ctx.topics[n.id];
    return !!state?.readAt || !!state?.placement;
  };
  const openedLevels = new Set(nodes.filter(opened).map((n) => n.level));

  const eligible = new Set<string>();
  for (const deckId of new Set(fresh.map((c) => c.deckId))) {
    const own = owners.get(deckId);
    if (aboveReachedLevel(deckLevels[deckId] ?? lowestLevel(own ?? []), reached)) continue;
    const ok = own ? own.some(opened) : openedLevels.has(deckLevels[deckId] ?? '');
    if (ok || graded.has(deckId)) eligible.add(deckId);
  }
  return fresh.filter((c) => eligible.has(c.deckId));
}

function lowestLevel(nodes: readonly TopicNode[]): string | undefined {
  return nodes
    .map((n) => n.level)
    .sort((a, b) => LEVELS.indexOf(a as Level) - LEVELS.indexOf(b as Level))[0];
}

/**
 * Goal route first, then the next lesson, then what is left of the levels below the current one
 * (lowest first), then the current level's lesson decks, its completion decks, and anything above.
 */
export function prioritizeFreshCards<C extends CardRef>(
  cards: readonly C[],
  spine: string[],
  nodes: TopicNode[],
  deckLevels: Record<string, string>,
  ctx: TopicContext,
  goal?: LearningGoal,
): C[] {
  const routeDecks = new Set(
    (goal?.topicId ? goalRoute(goal.topicId, spine, nodes) : [])
      .filter((node) => !pathDone(node, ctx))
      .flatMap((node) => node.vocabIds),
  );
  const next = goal?.topicId
    ? (recommendedForGoal(goal.topicId, spine, nodes, ctx) ?? recommendedNext(spine, nodes, ctx))
    : recommendedNext(spine, nodes, ctx);
  const nextDecks = new Set(next?.vocabIds ?? []);
  // A learner who placed out of every topic has no next lesson, so `next.level` is
  // undefined and the level bands below can never match — every deck would fall to the last band and
  // the level structure would dissolve into one shuffle. Fall back to the highest level
  // they have actually reached, which is where their vocabulary work belongs.
  const currentLevel =
    next?.level ??
    nodes
      .filter((n) => ctx.topics[n.id]?.placement || ctx.topics[n.id]?.readAt)
      .map((n) => n.level)
      .sort()
      .pop();
  // A deck no topic lists in `vocab:` is a Wortliste completion deck. It teaches
  // the level's lexis, not any lesson's, so it belongs behind the decks that do.
  const owned = new Set(nodes.flatMap((n) => n.vocabIds));
  const rank = (level: string | undefined) => (level ? LEVELS.indexOf(level as Level) : -1);
  const current = rank(currentLevel);
  function priority(card: CardRef) {
    if (routeDecks.has(card.deckId)) return 0;
    if (nextDecks.has(card.deckId)) return 1;
    const level = rank(deckLevels[card.deckId]);
    // A word a lower level left unlearned comes before the current level's: a B1 text
    // assumes the A2 words, and they are the more frequent ones. Below the current level a
    // learner's decks are all opened, so with ~3400 B1 words and 15 new cards a day, a band
    // behind the current level would never be reached. Lowest level first: A1, then A2.
    if (level >= 0 && current >= 0 && level < current) return 2 + level / LEVELS.length;
    // The current level's lesson decks come before its Wortliste completion decks: closing
    // the A2 Wortliste put ~680 completion words beside ~250 lesson words, and a learner who
    // finished their unit's deck would otherwise meet `Volleyball` shuffled in with the
    // vocabulary of the unit they are about to study.
    if (level === current) return owned.has(card.deckId) ? 3 : 4;
    return 5;
  }
  // Shuffle, then stable-sort by priority: curriculum order decides which decks
  // come first, chance decides the order inside a deck. Sorting by card id
  // instead served the same words in the same sequence every single session.
  return shuffle(cards).sort((a, b) => priority(a) - priority(b));
}

// ---------------------------------------------------------------------------
// Pattern cards: fresh Formen and Muster cards share one ration
// ---------------------------------------------------------------------------

/** How many stored states end in each pattern direction or belong to each Muster kind. */
function startedPatternCards<C extends CardRef>(
  cards: readonly C[],
  states: ReviewContext['cards'],
): Map<string, number> {
  const kindOf = new Map<string, string>();
  for (const card of cards) if (card.muster) kindOf.set(card.id, card.muster.kind);
  const started = new Map<string, number>();
  const bump = (key: string) => started.set(key, (started.get(key) ?? 0) + 1);
  for (const id of Object.keys(states)) {
    if (id.endsWith('::formen')) bump('formen');
    else if (id.endsWith('::muster')) {
      bump('muster');
      const kind = kindOf.get(id);
      if (kind) bump(kind);
    }
  }
  return started;
}

/**
 * Take one card from each queue in turn, the given queue order first; a queue that runs dry
 * leaves the rest to the others, so no card is dropped and none waits behind an empty turn.
 */
function roundRobin<C>(queues: readonly (readonly C[])[]): C[] {
  const out: C[] = [];
  for (let i = 0; queues.some((q) => i < q.length); i++)
    for (const q of queues) if (i < q.length) out.push(q[i]!);
  return out;
}

/**
 * Muster cards in fresh order: round-robin across the three kinds, within a kind lower `level`
 * first, then file order. The kind with the fewest cards ever started leads (ties in
 * `MUSTER_KINDS` order), so a share of one or two a day reaches every kind over the days instead
 * of restarting at Rektion each time. `started` is `startedPatternCards`.
 */
export function orderMusterFresh<C extends CardRef>(
  muster: readonly C[],
  started: ReadonlyMap<string, number> = new Map(),
): C[] {
  const rank = (card: C) => LEVELS.indexOf(card.muster!.level as Level);
  const kinds = [...MUSTER_KINDS].sort((a, b) => (started.get(a) ?? 0) - (started.get(b) ?? 0));
  return roundRobin(
    kinds.map((kind) =>
      muster
        .filter((card) => card.muster?.kind === kind)
        .sort(
          (a, b) =>
            rank(a) - rank(b) ||
            a.deckId.localeCompare(b.deckId) ||
            a.muster!.order - b.muster!.order,
        ),
    ),
  );
}

/**
 * The pattern family's fresh order: Formen and Muster cards alternate, so the hundreds of
 * eligible Formen cards cannot starve the Muster cards of the shared ration, nor the reverse.
 * The kind with fewer cards ever started leads, Formen on a tie. `formen` keeps the order the
 * curriculum gave it; `muster` is ordered by `orderMusterFresh`. `all` is every card the queue
 * was planned from, which names the Muster kind of a stored id.
 */
export function interleavePatternFresh<C extends CardRef>(
  formen: readonly C[],
  muster: readonly C[],
  all: readonly C[],
  states: ReviewContext['cards'],
): C[] {
  const started = startedPatternCards(all, states);
  const musterOrdered = orderMusterFresh(muster, started);
  const musterLeads = (started.get('muster') ?? 0) < (started.get('formen') ?? 0);
  return roundRobin(musterLeads ? [musterOrdered, formen] : [formen, musterOrdered]);
}

// ---------------------------------------------------------------------------
// Review planning — the ONE rule for "what does a review queue contain"
// ---------------------------------------------------------------------------

/** Fresh-card gating context, exactly as the pages pass it to the islands. */
export interface ReviewGate {
  /** topic ids in recommended-path order (getCurriculum().spine) */
  spine: string[];
  nodes: TopicNode[];
  /** deck id → CEFR level, for gating fresh cards of decks no topic owns */
  deckLevels: Record<string, string>;
  /** every level checkpoint: covering one opens the next level (src/lib/level-gate.ts) */
  doors: readonly LevelDoor[];
}

/** Everything planReview reads from the store — callers load it and pass it in. */
export interface ReviewContext extends TopicContext {
  goal?: LearningGoal;
}

export { DAILY_NEW_CARDS, PATTERN_DAILY_NEW_CARDS };

export interface ReviewPlanOpts {
  /**
   * Which card family this queue deals (src/lib/srs.ts `CardFamily`). `vocab` (default): the
   * recognition and production cards, exactly as before pattern cards existed. `pattern`: the
   * Formen cards — their own daily ration (`PATTERN_DAILY_NEW_CARDS` unless `dailyNewCap`
   * says otherwise) counted over pattern cards alone, and a fresh one only for a word whose
   * production card has been graded. A queue never mixes the two.
   */
  family?: CardFamily;
  /**
   * Cap on never-graded cards mixed into this one queue. Defaults to the daily cap when there is
   * one, so a learner who chose 25 a day can be dealt 25 in one sitting, and to 15 without one.
   */
  newLimit?: number;
  /**
   * Cap on never-graded cards of this family introduced *today*, counted across surfaces from
   * the card states themselves. Defaults to the family's cap (DAILY_NEW_CARDS, or
   * PATTERN_DAILY_NEW_CARDS for `pattern`) whenever a `gate` is given,
   * and to no cap without one — the same carve-out eligibility already makes: the
   * per-deck page is ungated because studying one deck directly is an explicit
   * opt-in, and it should not be rationed like the daily flow.
   */
  dailyNewCap?: number;
  /** cap on due cards in the queue (default unlimited) */
  maxDue?: number;
  /** cap on the whole queue (default unlimited) */
  maxTotal?: number;
  /**
   * When fresh cards join the queue. `always` (default): whenever the caps
   * leave room. `top-up`: only when 0 < total due < minDue — a session with
   * nothing due at all adds no fresh cards either (the daily session skips
   * straight to training then; this preserves SessionFlow's historical rule).
   */
  freshPolicy?: { kind: 'always' } | { kind: 'top-up'; minDue: number };
  now?: Date;
}

export interface ReviewPlanResult<C extends CardRef = CardDef> {
  /** ranked due cards (capped) followed by prioritized fresh cards (capped) */
  queue: C[];
  /** due cards actually in the queue */
  dueCount: number;
  /** fresh cards actually in the queue */
  freshCount: number;
  /** queue.length — always dueCount + freshCount */
  total: number;
  /** due cards cut off by the caps (offered as an optional extra round) */
  dueRemaining: number;
}

/**
 * Build a review queue: most-overdue due cards first (capped), then fresh
 * cards from eligible decks in curriculum-priority order (capped). Pure and
 * synchronous — every surface that shows or runs a review (Heute tile,
 * /ueben/wiederholen, the daily session) plans through here, so their
 * numbers can never disagree. Without a gate the fresh pool is ungated and
 * shuffled (the per-deck page: studying a deck directly is an opt-in).
 */
export function planReview<C extends CardRef>(
  cards: readonly C[],
  gate: ReviewGate | undefined,
  ctx: ReviewContext,
  opts: ReviewPlanOpts = {},
): ReviewPlanResult<C> {
  const family = opts.family ?? 'vocab';
  const familyCap = family === 'pattern' ? PATTERN_DAILY_NEW_CARDS : DAILY_NEW_CARDS;
  const {
    dailyNewCap = gate ? familyCap : Infinity,
    newLimit = Number.isFinite(dailyNewCap) ? dailyNewCap : familyCap,
    maxDue = Infinity,
    maxTotal = Infinity,
    freshPolicy = { kind: 'always' },
    now,
  } = opts;
  const { due, fresh: unlayered } = splitQueue(
    cards.filter((card) => directionFamily(card.dir) === family),
    ctx.cards,
    now,
  );
  // A pattern card is layered on a word the learner already produces: it turns fresh only once
  // the same word's production (x-de) card has been graded at least once. The signal is the
  // card's own state (`reps > 0`), the same "started" `wordMastery` reads per direction —
  // `wordMastery` itself would also open on the recognition card alone. A due pattern card
  // stays due whatever happened since.
  // A Muster card is layered on no word, so this rule passes it untouched; the level gate below
  // is what holds it back.
  const fresh =
    family === 'pattern'
      ? unlayered.filter(
          (card) =>
            card.dir !== 'formen' ||
            (ctx.cards[cardId(card.deckId, card.de, 'x-de')]?.reps ?? 0) > 0,
        )
      : unlayered;
  const dueQueue = rankDueCards(due, ctx.cards).slice(0, Math.min(maxDue, maxTotal));

  // Today's remaining budget, counted over this family alone. Spent budget shrinks every later
  // queue this day, which is the whole point: the cap has to survive a page reload to mean
  // anything.
  const budget = Math.max(0, dailyNewCap - introducedToday(ctx.cards, now, family));

  const wantFresh =
    freshPolicy.kind === 'always' || (due.length > 0 && due.length < freshPolicy.minDue);
  let freshQueue: C[] = [];
  if (wantFresh) {
    // Word-layered cards (vocabulary, Formen) take the deck gate and the curriculum order. A
    // Muster card belongs to no deck a topic owns: it takes the level gate alone, and its own order.
    const layered = fresh.filter((card) => card.dir !== 'muster');
    const pool = gate
      ? eligibleFreshCards(layered, gate.spine, gate.nodes, gate.deckLevels, ctx, {
          doors: gate.doors,
          goal: ctx.goal,
        })
      : layered;
    const ordered = gate
      ? prioritizeFreshCards(pool, gate.spine, gate.nodes, gate.deckLevels, ctx, ctx.goal)
      : shuffle(pool);
    const musterFresh = fresh.filter((card) => card.dir === 'muster');
    const reached =
      gate && musterFresh.length > 0
        ? reachedLevel(
            { spine: gate.spine, nodes: gate.nodes, doors: gate.doors, goal: ctx.goal },
            ctx,
          )
        : undefined;
    const muster = musterFresh.filter((card) => !aboveReachedLevel(card.muster?.level, reached));
    const merged =
      muster.length > 0 ? interleavePatternFresh(ordered, muster, cards, ctx.cards) : ordered;
    freshQueue = merged.slice(
      0,
      Math.max(0, Math.min(newLimit, budget, maxTotal - dueQueue.length)),
    );
  }

  return {
    // Spacing runs over the assembled queue, so a due card and a fresh card of
    // the same word cannot meet at the seam either. It only moves a card when
    // its word just came up, so due-before-fresh survives everywhere else.
    queue: spaceSiblings([...dueQueue, ...freshQueue]),
    dueCount: dueQueue.length,
    freshCount: freshQueue.length,
    total: dueQueue.length + freshQueue.length,
    dueRemaining: due.length - dueQueue.length,
  };
}
