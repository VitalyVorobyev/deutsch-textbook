import { describe, expect, test } from 'bun:test';
import {
  planReview,
  prioritizeFreshCards,
  type ReviewContext,
  type ReviewGate,
} from '../src/lib/decks';
import type { TopicNode } from '../src/lib/mastery';
import {
  DAILY_NEW_CARD_CHOICES,
  DAILY_NEW_CARDS,
  PATTERN_DAILY_NEW_CARD_CHOICES,
  PATTERN_DAILY_NEW_CARDS,
  dailyNewCardsChoice,
  patternDailyNewCardsChoice,
} from '../src/lib/daily-new-cards';
import { gradeCard, Rating, type CardDef } from '../src/lib/srs';
import type { StoredCard } from '../src/lib/store';

const topicNode = (id: string, deckId: string): TopicNode => ({
  id,
  path: `/topics/a1/${id}`,
  level: 'A1',
  kind: 'grammar',
  title_de: id,
  title_en: id,
  title_ru: id,
  prerequisites: [],
  exerciseSets: [`a1/${id}`],
  vocabIds: [deckId],
  readingIds: [],
  pretestId: `a1/${id}-pretest`,
});

const basis = topicNode('basis', 'basis-deck');
const zweit = topicNode('zweit', 'zweit-deck');
const gate: ReviewGate = {
  spine: ['basis', 'zweit'],
  nodes: [basis, zweit],
  deckLevels: { 'basis-deck': 'A1', 'zweit-deck': 'A1' },
  doors: [],
};

const card = (deckId: string, de: string, dir: 'de-x' | 'x-de' = 'de-x'): CardDef => ({
  id: `${deckId}::${de}::${dir}`,
  deckId,
  dir,
  de,
  en: 'word',
  ru: 'слово',
  exampleDe: 'Ein Wort.',
  exampleEn: 'A word.',
  exampleRu: 'Слово.',
  pos: 'noun',
});

/** Both flashcards a vocabulary entry produces — recognition and production. */
const bothDirections = (deckId: string, de: string): CardDef[] => [
  card(deckId, de, 'de-x'),
  card(deckId, de, 'x-de'),
];

/** a graded card whose review fell due `daysAgo` days ago */
const dueState = (daysAgo: number): StoredCard => ({
  due: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
  stability: 1,
  difficulty: 5,
  elapsed_days: 1,
  scheduled_days: 1,
  learning_steps: 0,
  reps: 2,
  lapses: 0,
  state: 2,
});

/** ctx with the basis topic opened, so basis-deck fresh cards are eligible */
const ctx = (cards: Record<string, StoredCard>): ReviewContext => ({
  attempts: [],
  cards,
  topics: { basis: { readAt: 1 } },
});

const fresh = (n: number, deckId = 'basis-deck') =>
  Array.from({ length: n }, (_, i) => card(deckId, `Neu${i}`));

describe('planReview', () => {
  test('counts always agree: total === queue.length === dueCount + freshCount', () => {
    const dueCards = [card('basis-deck', 'Alt0'), card('basis-deck', 'Alt1')];
    const states = { [dueCards[0].id]: dueState(2), [dueCards[1].id]: dueState(1) };
    const plan = planReview([...dueCards, ...fresh(4)], gate, ctx(states), { newLimit: 3 });
    expect(plan.total).toBe(plan.queue.length);
    expect(plan.total).toBe(plan.dueCount + plan.freshCount);
    expect(plan.dueCount).toBe(2);
    expect(plan.freshCount).toBe(3);
    expect(plan.dueRemaining).toBe(0);
  });

  test('due cards come first, most overdue first', () => {
    const older = card('basis-deck', 'Uralt');
    const newer = card('basis-deck', 'Neulich');
    const states = { [older.id]: dueState(5), [newer.id]: dueState(1) };
    const plan = planReview([newer, older, ...fresh(1)], gate, ctx(states), { newLimit: 1 });
    expect(plan.queue.map((c) => c.de)).toEqual(['Uralt', 'Neulich', 'Neu0']);
  });

  // Showing "Brot → bread" and then "bread → Brot" hands the learner the answer
  // to the card they are about to be asked to produce.
  test('the two directions of a word never sit next to each other', () => {
    const cards = ['Brot', 'Milch', 'Apfel', 'Wasser', 'Käse', 'Butter'].flatMap((de) =>
      bothDirections('basis-deck', de),
    );
    for (let run = 0; run < 20; run++) {
      const queue = planReview(cards, gate, ctx({}), { newLimit: 12 }).queue;
      expect(queue.length).toBe(12);
      for (let i = 1; i < queue.length; i++) {
        const previous = queue[i - 1]!;
        const current = queue[i]!;
        expect(`${current.deckId}::${current.de}`).not.toBe(`${previous.deckId}::${previous.de}`);
      }
    }
  });

  test('a due card and a fresh card of the same word are separated too', () => {
    const [recognition, production] = bothDirections('basis-deck', 'Brot');
    // recognition is graded and due; production has never been seen — they would
    // otherwise meet exactly at the due/fresh seam.
    const filler = ['Milch', 'Apfel', 'Wasser'].flatMap((de) => bothDirections('basis-deck', de));
    const plan = planReview(
      [recognition!, production!, ...filler],
      gate,
      ctx({ [recognition!.id]: dueState(3) }),
      { newLimit: 7 },
    );
    const positions = plan.queue.map((c) => c.id);
    expect(
      Math.abs(positions.indexOf(recognition!.id) - positions.indexOf(production!.id)),
    ).toBeGreaterThan(1);
  });

  test('a queue too small to separate a word still keeps both cards', () => {
    const cards = bothDirections('basis-deck', 'Brot');
    const plan = planReview(cards, gate, ctx({}), { newLimit: 2 });
    expect(plan.queue.length).toBe(2);
    expect(plan.total).toBe(2);
  });

  test('the fresh order is not the same every session', () => {
    const cards = Array.from({ length: 12 }, (_, i) => card('basis-deck', `Neu${i}`));
    const orders = new Set(
      Array.from({ length: 25 }, () =>
        planReview(cards, gate, ctx({}), { newLimit: 12 })
          .queue.map((c) => c.de)
          .join(),
      ),
    );
    expect(orders.size).toBeGreaterThan(1);
  });

  test('random ties never disturb the overdue ranking', () => {
    const cards = ['Alt', 'Mittel', 'Frisch'].map((de) => card('basis-deck', de));
    const states = {
      [cards[0]!.id]: dueState(9),
      [cards[1]!.id]: dueState(5),
      [cards[2]!.id]: dueState(1),
    };
    for (let run = 0; run < 10; run++) {
      const plan = planReview(cards, gate, ctx(states), { newLimit: 0 });
      expect(plan.queue.map((c) => c.de)).toEqual(['Alt', 'Mittel', 'Frisch']);
    }
  });

  test('always policy fills fresh up to newLimit', () => {
    const plan = planReview(fresh(10), gate, ctx({}), { newLimit: 4 });
    expect(plan.freshCount).toBe(4);
    expect(plan.dueCount).toBe(0);
    expect(plan.total).toBe(4);
  });

  test('top-up with nothing due adds no fresh cards (SessionFlow skips to training)', () => {
    const plan = planReview(fresh(10), gate, ctx({}), {
      newLimit: 15,
      maxDue: 15,
      maxTotal: 15,
      freshPolicy: { kind: 'top-up', minDue: 5 },
    });
    expect(plan.total).toBe(0);
    expect(plan.queue).toEqual([]);
  });

  test('top-up below minDue tops the queue up with fresh cards', () => {
    const dueCards = [card('basis-deck', 'Alt0'), card('basis-deck', 'Alt1')];
    const states = { [dueCards[0].id]: dueState(1), [dueCards[1].id]: dueState(1) };
    const plan = planReview([...dueCards, ...fresh(20)], gate, ctx(states), {
      newLimit: 15,
      maxDue: 15,
      maxTotal: 15,
      freshPolicy: { kind: 'top-up', minDue: 5 },
    });
    expect(plan.dueCount).toBe(2);
    expect(plan.freshCount).toBe(13); // maxTotal − dueCount
    expect(plan.total).toBe(15);
  });

  test('top-up at or above minDue adds no fresh cards', () => {
    const dueCards = Array.from({ length: 5 }, (_, i) => card('basis-deck', `Alt${i}`));
    const states = Object.fromEntries(dueCards.map((c) => [c.id, dueState(1)]));
    const plan = planReview([...dueCards, ...fresh(20)], gate, ctx(states), {
      newLimit: 15,
      maxDue: 15,
      maxTotal: 15,
      freshPolicy: { kind: 'top-up', minDue: 5 },
    });
    expect(plan.dueCount).toBe(5);
    expect(plan.freshCount).toBe(0);
    expect(plan.total).toBe(5);
  });

  test('maxTotal caps the due queue and dueRemaining counts the cutoff', () => {
    const dueCards = Array.from({ length: 8 }, (_, i) => card('basis-deck', `Alt${i}`));
    const states = Object.fromEntries(dueCards.map((c) => [c.id, dueState(1)]));
    const plan = planReview([...dueCards, ...fresh(5)], gate, ctx(states), {
      newLimit: 15,
      maxDue: 6,
      maxTotal: 6,
    });
    expect(plan.dueCount).toBe(6);
    expect(plan.freshCount).toBe(0); // 'always', but maxTotal is already spent on due
    expect(plan.dueRemaining).toBe(2);
    expect(plan.total).toBe(6);
  });

  test('gate excludes fresh cards from unopened decks', () => {
    const dueBasis = card('basis-deck', 'Alt');
    const states = { [dueBasis.id]: dueState(1) };
    const plan = planReview(
      [dueBasis, ...fresh(2, 'basis-deck'), ...fresh(2, 'zweit-deck')],
      gate,
      ctx(states),
      { newLimit: 15 },
    );
    expect(plan.dueCount).toBe(1);
    // zweit is unopened and has no graded cards → only basis-deck fresh is eligible
    expect(plan.freshCount).toBe(2);
    expect(plan.queue.slice(1).every((c) => c.deckId === 'basis-deck')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// The daily new-card budget
// ---------------------------------------------------------------------------

/** a card introduced (first graded) on `date`, still in learning */
const introduced = (date: string): StoredCard => ({
  due: new Date(Date.now() + 600_000).toISOString(),
  stability: 1,
  difficulty: 5,
  elapsed_days: 0,
  scheduled_days: 0,
  learning_steps: 1,
  reps: 1,
  lapses: 0,
  state: 1,
  last_review: new Date().toISOString(),
  introducedAt: date,
});

const today = () => {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${String(d.getDate()).padStart(2, '0')}`;
};

describe('the daily new-card budget survives a reload', () => {
  test('a second queue on the same day introduces nothing more', () => {
    // The bug this pins: newLimit caps one queue *build*, and planReview re-runs on
    // every mount. Reloading the word-card run used to deal the next 15 fresh cards,
    // and the next, and the next — a debt FSRS then delivers for months.
    const pool = fresh(60);
    const first = planReview(pool, gate, ctx({}), { newLimit: 15 });
    expect(first.freshCount).toBe(15);

    // the learner grades all 15 — they are no longer "fresh", and the day is spent
    const states = Object.fromEntries(first.queue.map((c) => [c.id, introduced(today())]));
    const second = planReview(pool, gate, ctx(states), { newLimit: 15 });
    expect(second.freshCount).toBe(0);
  });

  test('a partly spent day deals only the remainder', () => {
    const pool = fresh(60);
    const states = Object.fromEntries(fresh(4).map((c) => [c.id, introduced(today())]));
    const plan = planReview(pool, gate, ctx(states), { newLimit: 15 });
    expect(plan.freshCount).toBe(11); // DAILY_NEW_CARDS(15) − 4 already introduced
  });

  test("yesterday's introductions do not spend today's budget", () => {
    const pool = fresh(60);
    const states = Object.fromEntries(fresh(15).map((c) => [c.id, introduced('2020-01-01')]));
    const plan = planReview(pool, gate, ctx(states), { newLimit: 15 });
    expect(plan.freshCount).toBe(15);
  });

  test('a card with no introducedAt (graded before the field existed) is not today', () => {
    // Back-compat: an old profile's cards carry no introducedAt. They must read as
    // "not introduced today" — otherwise every returning learner would find their
    // budget mysteriously spent.
    const pool = fresh(60);
    const states = Object.fromEntries(fresh(20).map((c) => [c.id, dueState(1)]));
    const plan = planReview(pool, gate, ctx(states), { newLimit: 15 });
    expect(plan.freshCount).toBe(15);
  });

  test('the ungated per-deck page is not rationed', () => {
    // Studying one deck directly is an explicit opt-in — the same carve-out
    // eligibility already makes by skipping the gate.
    const pool = fresh(60);
    const states = Object.fromEntries(fresh(15).map((c) => [c.id, introduced(today())]));
    const plan = planReview(pool, undefined, ctx(states), { newLimit: 15 });
    expect(plan.freshCount).toBe(15);
  });

  test('due cards are never rationed — only new ones are', () => {
    const dueCards = bothDirections('basis-deck', 'Alt');
    const states: Record<string, StoredCard> = {
      [dueCards[0]!.id]: dueState(3),
      [dueCards[1]!.id]: dueState(3),
      ...Object.fromEntries(fresh(15).map((c) => [c.id, introduced(today())])),
    };
    const plan = planReview([...dueCards, ...fresh(30)], gate, ctx(states), { newLimit: 15 });
    expect(plan.dueCount).toBe(2);
    expect(plan.freshCount).toBe(0);
  });
});

describe("the daily new-card budget is the learner's choice", () => {
  test('nothing stored, or anything that is not a choice, reads as the default of 15', () => {
    expect(DAILY_NEW_CARDS).toBe(15);
    expect([...DAILY_NEW_CARD_CHOICES]).toEqual([5, 10, 15, 20, 30, 40]);
    // '25' was a choice once and is not now: a stale stored value falls back, never strands.
    for (const stored of [
      null,
      undefined,
      '',
      'abc',
      '0',
      '12',
      '25',
      '-10',
      '30.0',
      '1e1',
      25,
      50,
      15.5,
    ])
      expect(dailyNewCardsChoice(stored)).toBe(15);
  });

  test('the word choices span an eightfold range around the default', () => {
    expect(Math.min(...DAILY_NEW_CARD_CHOICES)).toBe(5);
    expect(Math.max(...DAILY_NEW_CARD_CHOICES)).toBe(40);
    expect(DAILY_NEW_CARD_CHOICES).toContain(DAILY_NEW_CARDS);
  });

  test('every offered choice reads back as itself, stored as text or as a number', () => {
    for (const n of DAILY_NEW_CARD_CHOICES) {
      expect(dailyNewCardsChoice(String(n))).toBe(n);
      expect(dailyNewCardsChoice(n)).toBe(n);
    }
  });

  test('the pattern budget reads back the same way, with its own choices and default of 5', () => {
    expect(PATTERN_DAILY_NEW_CARDS).toBe(5);
    expect([...PATTERN_DAILY_NEW_CARD_CHOICES]).toEqual([5, 10, 15, 20, 30]);
    for (const n of PATTERN_DAILY_NEW_CARD_CHOICES) {
      expect(patternDailyNewCardsChoice(String(n))).toBe(n);
      expect(patternDailyNewCardsChoice(n)).toBe(n);
    }
    // a word-only choice is not a pattern choice, nor is anything unparsable
    for (const stored of [null, undefined, '', 'abc', '0', '40', 40, '25', '7', '10.0', 12.5])
      expect(patternDailyNewCardsChoice(stored)).toBe(5);
  });

  test('a gated plan with no cap given deals exactly the default, as before the setting', () => {
    expect(planReview(fresh(60), gate, ctx({})).freshCount).toBe(15);
  });

  test('a chosen budget sizes the queue too, so 40 a day is 40 in one sitting', () => {
    expect(planReview(fresh(60), gate, ctx({}), { dailyNewCap: 40 }).freshCount).toBe(40);
    expect(planReview(fresh(60), gate, ctx({}), { dailyNewCap: 25 }).freshCount).toBe(25);
    expect(planReview(fresh(60), gate, ctx({}), { dailyNewCap: 10 }).freshCount).toBe(10);
    // and the day stays rationed at the chosen number
    const states = Object.fromEntries(fresh(20).map((c) => [c.id, introduced(today())]));
    expect(planReview(fresh(60), gate, ctx(states), { dailyNewCap: 25 }).freshCount).toBe(5);
  });

  test('the ungated per-deck queue keeps its 15 whatever the budget', () => {
    expect(planReview(fresh(60), undefined, ctx({})).freshCount).toBe(15);
  });
});

describe('completion decks rank behind the lesson decks', () => {
  test('an unowned deck at the current level comes after the owned ones', () => {
    // Closing the A2 Wortliste puts ~680 completion words at the learner's level
    // against ~250 lesson words. In one flat band the lesson loses.
    const gateWithCompletion: ReviewGate = {
      spine: ['basis', 'zweit'],
      nodes: [basis, zweit],
      deckLevels: { 'basis-deck': 'A1', 'zweit-deck': 'A1', 'wortliste-deck': 'A1' },
      doors: [],
    };
    // basis is read (so it is behind the learner), making zweit the recommended next.
    const context: ReviewContext = {
      attempts: [],
      cards: {},
      topics: { basis: { readAt: 1, learned: true, manualAt: 1 }, zweit: { readAt: 1 } },
    };
    const pool = [...fresh(10, 'zweit-deck'), ...fresh(10, 'wortliste-deck')];
    const plan = planReview(pool, gateWithCompletion, context, { newLimit: 10 });

    expect(plan.freshCount).toBe(10);
    // every card dealt comes from the lesson deck, none from the completion deck
    expect(plan.queue.every((c) => c.deckId === 'zweit-deck')).toBe(true);
  });
});

describe('gradeCard stamps introducedAt exactly once, and only on a real introduction', () => {
  test('a never-seen card is stamped with today', () => {
    const graded = gradeCard(undefined, Rating.Good);
    expect(graded.introducedAt).toBe(today());
  });

  test('a legacy card (no introducedAt) is NOT stamped when reviewed', () => {
    // The bug: `stored?.introducedAt ?? localDateString(now)` reads right and stamps
    // every pre-existing card on its next ordinary review. A returning learner's
    // first fifteen reviews would then eat the whole day's new-card budget.
    const legacy = dueState(3);
    expect(legacy.introducedAt).toBeUndefined();
    const graded = gradeCard(legacy, Rating.Good);
    expect(graded.introducedAt).toBeUndefined();
  });

  test('an already-stamped card keeps its original date, it is not re-stamped', () => {
    const graded = gradeCard({ ...dueState(3), introducedAt: '2020-01-01' }, Rating.Good);
    expect(graded.introducedAt).toBe('2020-01-01');
  });

  test('a new card failed on its first day still counts as introduced that day', () => {
    // Why introducedAt is stored and not derived: FlashcardSession re-queues an
    // "Again" inside the session, so a failed new card reaches reps 2 on day one.
    // `reps === 1` would miss it and hand out extra new cards.
    const first = gradeCard(undefined, Rating.Again);
    const second = gradeCard(first, Rating.Good);
    expect(second.reps).toBe(2);
    expect(second.introducedAt).toBe(today());
  });

  test("a legacy card reviewed today does not spend the day's budget", () => {
    // The end-to-end statement of the bug, through planReview: a returning learner
    // whose profile predates the field works through fifteen old due cards, and must
    // still be offered their full fifteen new ones.
    const legacyCards = Array.from({ length: 15 }, (_, i) => card('basis-deck', `Alt${i}`));
    const states = Object.fromEntries(
      legacyCards.map((c) => [c.id, gradeCard(dueState(3), Rating.Good)]),
    );
    const plan = planReview([...legacyCards, ...fresh(30)], gate, ctx(states), { newLimit: 15 });
    expect(plan.freshCount).toBe(15);
  });
});

// Heute's due tile plans from card refs (ids rebuilt from headwords), not from the built
// cards, so the page stops inlining the corpus. The tile's numbers and the
// queue the word-card run deals must still be the same plan: same input order, same random
// draws, same queue.
describe('planReview over card refs', () => {
  /** A seeded Math.random, so two plans make the same shuffle draws. */
  function seeded<T>(run: () => T): T {
    const original = Math.random;
    let s = 20261010;
    Math.random = () => (s = (s * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;
    try {
      return run();
    } finally {
      Math.random = original;
    }
  }

  test('deals exactly the queue the built cards do', () => {
    const built = [
      ...['Alt0', 'Alt1', 'Alt2'].flatMap((de) => bothDirections('basis-deck', de)),
      ...Array.from({ length: 12 }, (_, i) => bothDirections('basis-deck', `Neu${i}`)).flat(),
      ...Array.from({ length: 6 }, (_, i) => bothDirections('zweit-deck', `Zwei${i}`)).flat(),
    ];
    const states = Object.fromEntries(built.slice(0, 6).map((c, i) => [c.id, dueState(i + 1)]));
    const refs = built.map(({ id, deckId, de, dir }) => ({ id, deckId, de, dir }));
    const fromCards = seeded(() => planReview(built, gate, ctx(states), { newLimit: 8 }));
    const fromRefs = seeded(() => planReview(refs, gate, ctx(states), { newLimit: 8 }));
    expect(fromRefs.queue.map((c) => c.id)).toEqual(fromCards.queue.map((c) => c.id));
    expect([fromRefs.dueCount, fromRefs.freshCount, fromRefs.dueRemaining]).toEqual([
      fromCards.dueCount,
      fromCards.freshCount,
      fromCards.dueRemaining,
    ]);
    expect(fromCards.dueCount).toBe(6);
    expect(fromCards.freshCount).toBe(8);
  });
});

// ---------------------------------------------------------------------------
// Which fresh cards come first
// ---------------------------------------------------------------------------

describe('fresh-card priority across levels', () => {
  const at = (id: string, level: 'A1' | 'A2' | 'B1', deckId: string): TopicNode => ({
    ...topicNode(id, deckId),
    path: `/topics/${level.toLowerCase()}/${id}`,
    level,
  });
  const a1 = at('a1-thema', 'A1', 'a1-deck');
  const a2 = at('a2-thema', 'A2', 'a2-deck');
  const b1Done = at('b1-erst', 'B1', 'b1-erst-deck');
  const b1Next = at('b1-naechst', 'B1', 'b1-next-deck');
  const nodes = [a1, a2, b1Done, b1Next];
  const spine = nodes.map((n) => n.id);
  const deckLevels = {
    'a1-deck': 'A1',
    'a1-wortliste': 'A1',
    'a2-deck': 'A2',
    'a2-wortliste': 'A2',
    'b1-erst-deck': 'B1',
    'b1-next-deck': 'B1',
    'b1-wortliste': 'B1',
  };
  // Everything up to the first B1 topic is done, so the next lesson is b1-naechst.
  const learned = { manual: 'learned' as const, readAt: 1 };
  const reachedB1: ReviewContext = {
    attempts: [],
    cards: {},
    topics: { 'a1-thema': learned, 'a2-thema': learned, 'b1-erst': learned },
  };

  test('the next lesson, then lower-level gaps lowest first, then the current level', () => {
    const cards = [
      card('b1-wortliste', 'Volleyball'),
      card('b1-erst-deck', 'Verein'),
      card('a2-wortliste', 'Ausweis'),
      card('a1-wortliste', 'Tisch'),
      card('b1-next-deck', 'Gesellschaft'),
      card('a2-deck', 'Geschenk'),
    ];
    const order = prioritizeFreshCards(cards, spine, nodes, deckLevels, reachedB1).map(
      (c) => c.deckId,
    );
    expect(order[0]).toBe('b1-next-deck');
    expect(order.slice(1, 4)).toEqual(['a1-wortliste', ...order.slice(2, 4)]);
    expect(new Set(order.slice(2, 4))).toEqual(new Set(['a2-deck', 'a2-wortliste']));
    expect(order.slice(4)).toEqual(['b1-erst-deck', 'b1-wortliste']);
  });
});
