/**
 * The fresh order of pattern cards (`orderPatternFresh`, src/lib/pattern-pacing.ts; ADR 0030):
 * weak focuses first, a floor for every kind, the gates untouched, and one order for the daily
 * session's pattern step and the Karten run.
 *
 * Every fixture states the fields its assertion reads: each vocabulary entry's part of speech and
 * forms, each Muster entry's citation and level, each card state's dates, each attempt's focus,
 * result and time, and the gate's topics. No assertion reads content/ or a snapshot.
 */
import { describe, expect, test } from 'bun:test';
import { focusIntroducedBy } from '@da/content/focus-tags';
import type { MusterFile, VocabEntry } from '@da/schema';
import { buildDeck, buildMusterDeck, gradeCard, Rating, type CardDef } from '../src/lib/srs';
import {
  PATTERN_DAILY_NEW_CARDS,
  planReview,
  type ReviewContext,
  type ReviewGate,
} from '../src/lib/decks';
import {
  PATTERN_FOCUS,
  PATTERN_KIND_FLOOR_DAYS,
  PATTERN_KINDS,
  orderPatternFresh,
  patternFoci,
  patternKind,
  rektionShapes,
} from '../src/lib/pattern-pacing';
import { planPatternStep } from '../src/lib/session-steps';
import { patternCardRefs, patternWordsOf, planKarten } from '../src/lib/karten';
import { decksOf } from '../src/lib/vocab-mastery';
import type { TopicNode } from '../src/lib/mastery';
import type { Attempt, StoredCard, TopicState } from '../src/lib/store';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const entry = (fields: Partial<VocabEntry> & Pick<VocabEntry, 'de' | 'pos'>): VocabEntry => ({
  en: 'gloss',
  ru: 'глосса',
  example_de: 'Ein Satz.',
  example_en: 'A sentence.',
  example_ru: 'Предложение.',
  accept: [],
  cards: 'both',
  ...fields,
});

/** `n` nouns with a plural and `m` strong verbs, in one A1 deck. */
function words(n: number, m: number): CardDef[] {
  return buildDeck('deck', [
    ...Array.from({ length: n }, (_, i) =>
      entry({ de: `Wort${i}`, pos: 'noun', gender: 'n', plural: `die Wort${i}e` }),
    ),
    ...Array.from({ length: m }, (_, i) =>
      entry({
        de: `fahren${i}`,
        pos: 'verb',
        praesens_3sg: 'fährt',
        praeteritum: 'fuhr',
        partizip2: 'gefahren',
        aux: 'sein',
      }),
    ),
  ]);
}

const frames = [
  { de: 'Ich warte ___ Bus.', answer: 'auf den', en: 'meaning', ru: 'значение' },
  { de: 'Wir warten ___ Zug.', answer: 'auf den', en: 'meaning', ru: 'значение' },
];
function muster(
  kind: MusterFile['kind'],
  rows: Array<{ de: string; level: 'A1' | 'A2' | 'B1' }>,
): MusterFile {
  return {
    id: `muster-${kind}`,
    kind,
    title_de: kind,
    title_en: kind,
    title_ru: kind,
    entries: rows.map((row, i) => ({
      id: `${kind}-${i}`,
      de: row.de,
      level: row.level,
      en: 'gloss',
      ru: 'глосса',
      frames,
    })),
  };
}

const rektion = buildMusterDeck(
  muster('rektion', [
    { de: 'warten auf + Akk', level: 'A1' },
    { de: 'denken an + Akk', level: 'A1' },
    { de: 'sich interessieren für + Akk', level: 'A1' },
    { de: 'helfen + Dat', level: 'A1' },
    { de: 'träumen von + Dat', level: 'B1' },
  ]),
);
const kollokation = buildMusterDeck(
  muster('kollokation', [
    { de: 'eine Frage stellen', level: 'A1' },
    { de: 'Platz nehmen', level: 'A1' },
  ]),
);
const redemittel = buildMusterDeck(
  muster('redemittel', [
    { de: 'Sollen wir …?', level: 'A1' },
    { de: 'Das sehe ich anders.', level: 'A1' },
  ]),
);

const topic = (id: string, level: string): TopicNode => ({
  id,
  path: `/topics/${level.toLowerCase()}/${id}`,
  level,
  kind: 'grammar',
  title_de: id,
  title_en: id,
  title_ru: id,
  prerequisites: [],
  exerciseSets: [],
  vocabIds: id === 'a1-basis' ? ['deck'] : [],
  readingIds: [],
  pretestId: `${level.toLowerCase()}/${id}-pretest`,
});
const nodes = [topic('a1-basis', 'A1'), topic('b1-basis', 'B1')];
const gate: ReviewGate = {
  spine: nodes.map((n) => n.id),
  nodes,
  deckLevels: { deck: 'A1' },
  doors: [],
};

const now = new Date('2026-12-15T12:00:00');
const day = 86_400_000;
/** First graded `daysAgo` days before `now`, not due for a month. */
const startedAgo = (daysAgo: number): StoredCard => ({
  ...gradeCard(undefined, Rating.Good, new Date(now.getTime() - daysAgo * day)),
  due: new Date(now.getTime() + 30 * day).toISOString(),
});

/** `wrong` wrong and `right` right verified attempts on one focus, before `now`. */
const attemptsOn = (focus: string, wrong: number, right = 0): Attempt[] =>
  Array.from({ length: wrong + right }, (_, i) => ({
    setId: 'a1/set',
    itemId: `${focus}-${i}`,
    itemType: 'cloze',
    correct: i >= wrong,
    given: '',
    focus,
    ts: now.getTime() - (i + 1) * 60_000,
  }));

/** Every word's production card graded ten days ago: every Formen card has passed its gate. */
function produced(cards: readonly CardDef[]): Record<string, StoredCard> {
  return Object.fromEntries(
    cards.filter((c) => c.dir === 'x-de').map((c) => [c.id, startedAgo(10)]),
  );
}

/** One card of every kind started yesterday, so no kind is on the floor today. */
function yesterdayOfEach(cards: readonly CardDef[]): Record<string, StoredCard> {
  const out: Record<string, StoredCard> = {};
  const seen = new Set<string>();
  for (const card of cards) {
    if (card.dir !== 'formen' && card.dir !== 'muster') continue;
    if (seen.has(patternKind(card))) continue;
    seen.add(patternKind(card));
    out[card.id] = startedAgo(1);
  }
  return out;
}

const ctx = (
  cards: Record<string, StoredCard>,
  attempts: Attempt[] = [],
  learned: string[] = [],
): ReviewContext => ({
  attempts,
  cards,
  topics: Object.fromEntries([
    ['a1-basis', { readAt: 1 } as TopicState],
    ...learned.map((id): [string, TopicState] => [id, { readAt: 1, manual: 'learned' }]),
  ]),
});

const freshOf = (plan: { queue: readonly CardDef[] }, states: Record<string, StoredCard>) =>
  plan.queue.filter((c) => !states[c.id]);
const kinds = (cards: readonly CardDef[]) => cards.map(patternKind);

// ---------------------------------------------------------------------------

describe('the mapping', () => {
  test('every tag it names is a registered focus tag', () => {
    for (const tags of Object.values(PATTERN_FOCUS))
      for (const tag of tags) expect(focusIntroducedBy).toHaveProperty(tag);
  });

  test('a Rektion citation is read into its shapes', () => {
    expect(rektionShapes('warten auf + Akk', 'A2')).toEqual(['rektionVerb']);
    expect(rektionShapes('achten auf + Akk', 'B1')).toEqual(['rektionVerbB1']);
    expect(rektionShapes('sich bewerben um + Akk, bei + Dat', 'A2')).toEqual([
      'rektionVerb',
      'rektionReflexiv',
      'praepositionAkk',
      'praepositionDat',
    ]);
    expect(rektionShapes('helfen + Dat', 'A2')).toEqual(['rektionDativ']);
    expect(rektionShapes('fragen + Akk', 'A2')).toEqual(['rektionKasus']);
    expect(rektionShapes('Angst vor + Dat', 'A2')).toEqual(['rektionNomen']);
  });

  test('a Formen card is a plural or a verb; a Muster card is its kind', () => {
    const cards = words(1, 1).filter((c) => c.dir === 'formen');
    expect(kinds(cards)).toEqual(['plural', 'verb']);
    expect(kinds([rektion[0]!, kollokation[0]!, redemittel[0]!])).toEqual([
      'rektion',
      'kollokation',
      'redemittel',
    ]);
  });
});

describe('orderPatternFresh', () => {
  const vocab = words(20, 20);
  const formen = vocab.filter((c) => c.dir === 'formen');
  const all = [...formen, ...rektion, ...kollokation, ...redemittel];
  const states = produced(vocab);

  test('with no weak focus, the kinds rotate, the fewest started first', () => {
    const order = orderPatternFresh(all, all, states, [], now);
    expect(kinds(order.slice(0, 5))).toEqual([
      'plural',
      'verb',
      'rektion',
      'kollokation',
      'redemittel',
    ]);
  });

  test('a weak focus pulls its kind forward, and every other kind waits for the floor', () => {
    // Every kind introduced a card yesterday: none is on the floor today.
    const yesterday = { ...states, ...yesterdayOfEach(all) };
    const fresh = all.filter((c) => !yesterday[c.id]);
    const order = orderPatternFresh(fresh, all, yesterday, ['praeteritum-vollverben'], now);
    expect(kinds(order.slice(0, 5))).toEqual(['verb', 'verb', 'verb', 'verb', 'verb']);
    // two pulled kinds take turns, the worse first
    const both = orderPatternFresh(
      fresh,
      all,
      yesterday,
      ['akkusativ-praepositionen', 'praeteritum-vollverben'],
      now,
    );
    expect(kinds(both.slice(0, 3))).toEqual(['rektion', 'verb', 'verb']);
  });

  test('within a pulled kind, the cards that practise the weak focus come first', () => {
    const order = orderPatternFresh(rektion, rektion, {}, ['verben-mit-dativ'], now);
    expect(order.map((c) => c.de)).toEqual([
      'rektion-3', // helfen + Dat: the one dative verb
      'rektion-0',
      'rektion-1',
      'rektion-2',
      'rektion-4', // B1 last
    ]);
  });

  test(`the floor: a kind idle ${PATTERN_KIND_FLOOR_DAYS} days takes a first slot, one idle less does not`, () => {
    const withAges = (kollokationAge: number) => ({
      ...states,
      ...yesterdayOfEach(all),
      [kollokation[0]!.id]: startedAgo(kollokationAge),
    });
    const head = (age: number) => {
      const s = withAges(age);
      return kinds(
        orderPatternFresh(
          all.filter((c) => !s[c.id]),
          all,
          s,
          ['praeteritum-vollverben'],
          now,
        ).slice(0, 5),
      );
    };
    expect(head(PATTERN_KIND_FLOOR_DAYS)).toEqual(['kollokation', 'verb', 'verb', 'verb', 'verb']);
    expect(head(PATTERN_KIND_FLOOR_DAYS - 1)).toEqual(['verb', 'verb', 'verb', 'verb', 'verb']);
  });

  test('no kind starves: over days of five cards, each appears within the floor', () => {
    let s: Record<string, StoredCard> = { ...states };
    const lastSeen = new Map<string, number>();
    for (let d = 0; d < 12; d++) {
      const today = new Date(now.getTime() + d * day);
      const fresh = all.filter((c) => !s[c.id]);
      const dealt = orderPatternFresh(fresh, all, s, ['praeteritum-vollverben'], today).slice(0, 5);
      for (const card of dealt) {
        s = { ...s, [card.id]: gradeCard(undefined, Rating.Good, today) };
        lastSeen.set(patternKind(card), d);
      }
      for (const kind of ['plural', 'rektion', 'kollokation', 'redemittel'])
        if (all.some((c) => patternKind(c) === kind && !s[c.id]))
          expect(d - (lastSeen.get(kind) ?? -1)).toBeLessThanOrEqual(PATTERN_KIND_FLOOR_DAYS);
    }
  });

  test('deterministic: the same state gives the same order, whatever the shuffles drew', () => {
    const cards = [...vocab, ...rektion, ...kollokation, ...redemittel];
    const plan = () =>
      freshOf(
        planReview(cards, gate, ctx(states, attemptsOn('praeteritum-vollverben', 5)), {
          family: 'pattern',
          now,
          dailyNewCap: 40,
        }),
        states,
      ).map((c) => c.id);
    const random = Math.random;
    try {
      Math.random = () => 0.01;
      const first = plan();
      Math.random = () => 0.99;
      expect(plan()).toEqual(first);
    } finally {
      Math.random = random;
    }
  });
});

describe('through planReview', () => {
  const vocab = words(20, 8);
  const cards = [...vocab, ...rektion, ...kollokation, ...redemittel];

  test('weak attempts on a focus pull its kind into the day’s ration', () => {
    const states = { ...produced(vocab), ...yesterdayOfEach(cards) };
    const plan = (attempts: Attempt[]) =>
      kinds(
        freshOf(planReview(cards, gate, ctx(states, attempts), { family: 'pattern', now }), states),
      );
    expect(plan([]).filter((k) => k === 'verb')).toHaveLength(1);
    // 5 of 5 wrong: weak. 1 of 5 wrong: not weak, so nothing moves.
    expect(plan(attemptsOn('praeteritum-vollverben', 5)).filter((k) => k === 'verb').length).toBe(
      5,
    );
    expect(plan(attemptsOn('praeteritum-vollverben', 1, 4))).toEqual(plan([]));
  });

  test('the gates hold: a pulled Formen card waits for its word, a pulled Muster card for its level', () => {
    // Only the nouns' production cards graded: no verb has passed its gate.
    const states = produced(vocab.filter((c) => c.pos === 'noun'));
    const verbs = freshOf(
      planReview(cards, gate, ctx(states, attemptsOn('praeteritum-vollverben', 5)), {
        family: 'pattern',
        now,
      }),
      states,
    ).filter((c) => patternKind(c) === 'verb');
    expect(verbs).toHaveLength(0);
    // träumen von + Dat is B1; the learner has not reached B1, so its weak focus deals nothing.
    const weakB1 = attemptsOn('verb-praeposition-b1', 5);
    const dealt = (learned: string[]) =>
      planReview(cards, gate, ctx(states, weakB1, learned), { family: 'pattern', now }).queue.map(
        (c) => c.de,
      );
    expect(dealt([])).not.toContain('rektion-4');
    expect(dealt(['b1-basis']).find((de) => de.startsWith('rektion-'))).toBe('rektion-4');
  });

  test('the session’s pattern step and the Karten run deal the same cards in the same order', () => {
    const states = { ...produced(vocab), ...yesterdayOfEach(cards) };
    const attempts = attemptsOn('praeteritum-vollverben', 5);
    const step = freshOf(
      planPatternStep(cards, gate, ctx(states, attempts), PATTERN_DAILY_NEW_CARDS, now),
      states,
    );
    const run = freshOf(
      planReview(cards, gate, ctx(states, attempts), { family: 'pattern', now }),
      states,
    );
    const karten = planKarten(
      decksOf(vocab),
      patternWordsOf(cards),
      gate,
      ctx(states, attempts),
      { words: 15, patterns: PATTERN_DAILY_NEW_CARDS },
      now,
    ).patterns.queue.filter((c) => !states[c.id]);
    expect(step.map((c) => c.id)).toEqual(run.map((c) => c.id));
    expect(karten.map((c) => c.id)).toEqual(run.map((c) => c.id));
    expect(kinds(run).filter((k) => k === 'verb').length).toBeGreaterThan(1);
  });
});

// ---------------------------------------------------------------------------
// Umformung: the sixth kind, pulled by the tags its entries name
// ---------------------------------------------------------------------------

describe('umformung', () => {
  const clause = (from: string, de: string, answer: string) => ({
    from,
    de,
    answer,
    en: 'meaning',
    ru: 'значение',
  });
  const umformungFile: MusterFile = {
    id: 'muster-umformung',
    kind: 'umformung',
    title_de: 'Umformung',
    title_en: 'Umformung',
    title_ru: 'Umformung',
    entries: [
      ['weil', 'A1', ['nebensatz-verbende', 'weil-denn']] as const,
      ['deshalb', 'A1', ['konjunktionaladverb-inversion']] as const,
      ['obwohl', 'A1', ['obwohl-trotzdem']] as const,
    ].map(([id, level, focus]) => ({
      id,
      de: `…, ${id} …`,
      level,
      en: 'gloss',
      ru: 'глосса',
      focus: [...focus],
      frames: [
        clause(
          'Ich bin krank. Ich bleibe zu Hause.',
          `Ich bleibe zu Hause, ${id} ___.`,
          'ich krank bin',
        ),
        clause('Es regnet. Wir bleiben hier.', `Wir bleiben hier, ${id} ___.`, 'es regnet'),
      ],
    })),
  };
  const umformung = buildMusterDeck(umformungFile);
  const vocab = words(20, 20);
  const formen = vocab.filter((c) => c.dir === 'formen');
  const all = [...formen, ...rektion, ...kollokation, ...redemittel, ...umformung];
  const states = produced(vocab);

  test('is a kind of its own, and its cards carry the tags their entries name', () => {
    expect(kinds(umformung)).toEqual(['umformung', 'umformung', 'umformung']);
    expect(umformung.map(patternFoci)).toEqual([
      ['nebensatz-verbende', 'weil-denn'],
      ['konjunktionaladverb-inversion'],
      ['obwohl-trotzdem'],
    ]);
    // the shape itself names no tag: an entry without `focus` would get no pull
    expect(PATTERN_FOCUS.umformung).toEqual([]);
  });

  test('with no weak focus it takes its turn in the rotation, last of six', () => {
    expect(kinds(orderPatternFresh(all, all, states, [], now).slice(0, 6))).toEqual([
      'plural',
      'verb',
      'rektion',
      'kollokation',
      'redemittel',
      'umformung',
    ]);
  });

  test('a weak focus an entry names pulls that card first, and only that card', () => {
    const yesterday = { ...states, ...yesterdayOfEach(all) };
    const fresh = all.filter((c) => !yesterday[c.id]);
    const order = orderPatternFresh(fresh, all, yesterday, ['obwohl-trotzdem'], now);
    expect(order[0]!.de).toBe('obwohl');
    // the kind's other cards go back into the rotation: the pull reaches the tagged card alone
    expect(kinds(order.slice(1, 3))).not.toContain('umformung');
  });

  test(`the floor: idle ${PATTERN_KIND_FLOOR_DAYS} days, it takes a first slot against a pulled kind`, () => {
    const head = (age: number) => {
      const s = { ...states, ...yesterdayOfEach(all), [umformung[0]!.id]: startedAgo(age) };
      return kinds(
        orderPatternFresh(
          all.filter((c) => !s[c.id]),
          all,
          s,
          ['praeteritum-vollverben'],
          now,
        ).slice(0, 5),
      );
    };
    expect(head(PATTERN_KIND_FLOOR_DAYS)).toEqual(['umformung', 'verb', 'verb', 'verb', 'verb']);
    expect(head(PATTERN_KIND_FLOOR_DAYS - 1)).toEqual(['verb', 'verb', 'verb', 'verb', 'verb']);
  });

  test('the Karten plan keeps the tags: its order is the run’s order', () => {
    const refs = patternCardRefs(patternWordsOf(all));
    const byId = new Map(refs.map((ref) => [ref.id, ref]));
    for (const card of umformung) expect(byId.get(card.id)!.focus).toEqual(card.focus!);
    const yesterday = { ...states, ...yesterdayOfEach(all) };
    const ids = (cards: readonly { id: string }[]) => cards.map((c) => c.id);
    expect(
      ids(
        orderPatternFresh(
          refs.filter((c) => !yesterday[c.id]),
          refs,
          yesterday,
          ['weil-denn'],
          now,
        ),
      ).slice(0, 5),
    ).toEqual(
      ids(
        orderPatternFresh(
          all.filter((c) => !yesterday[c.id]),
          all,
          yesterday,
          ['weil-denn'],
          now,
        ),
      ).slice(0, 5),
    );
  });
});

// ---------------------------------------------------------------------------
// Deklination and Präposition: kinds seven and eight, pulled the same way
// ---------------------------------------------------------------------------

describe('deklination and praeposition', () => {
  /** Two A1 cards of a form kind; `tag` is the focus tag the second entry names. */
  const formKind = (kind: 'deklination' | 'praeposition', tag: string) => {
    const file = muster(kind, [
      { de: 'Zeile 1', level: 'A1' },
      { de: 'Zeile 2', level: 'A1' },
    ]);
    file.entries[0]!.focus = ['wechsel-akk-dat'];
    file.entries[1]!.focus = [tag];
    return buildMusterDeck(file);
  };
  const deklination = formKind('deklination', 'adjektiv-unbestimmt');
  const praeposition = formKind('praeposition', 'wo-wohin');
  const vocab = words(20, 20);
  const formen = vocab.filter((c) => c.dir === 'formen');
  const all = [...formen, ...rektion, ...redemittel, ...deklination, ...praeposition];
  const states = produced(vocab);

  test('each is a kind of its own, whose pull is the tags its entries name', () => {
    expect(PATTERN_KINDS).toHaveLength(8);
    expect(kinds([deklination[0]!, praeposition[0]!])).toEqual(['deklination', 'praeposition']);
    expect(patternFoci(deklination[1]!)).toEqual(['adjektiv-unbestimmt']);
    expect(patternFoci(praeposition[1]!)).toEqual(['wo-wohin']);
  });

  test('a weak focus pulls the entry that names it before the entry above it in the file', () => {
    const yesterday = { ...states, ...yesterdayOfEach(all) };
    // yesterdayOfEach starts the first card of each kind: offer both again to compare them
    for (const card of [...deklination, ...praeposition]) delete yesterday[card.id];
    const fresh = all.filter((c) => !yesterday[c.id]);
    const order = orderPatternFresh(
      fresh,
      all,
      yesterday,
      ['wo-wohin', 'adjektiv-unbestimmt'],
      now,
    );
    expect(order.slice(0, 2).map((c) => c.id)).toEqual([praeposition[1]!.id, deklination[1]!.id]);
  });

  test('each keeps the floor against a pulled kind', () => {
    for (const cards of [deklination, praeposition]) {
      const s = {
        ...states,
        ...yesterdayOfEach(all),
        [cards[0]!.id]: startedAgo(PATTERN_KIND_FLOOR_DAYS),
      };
      const fresh = all.filter((c) => !s[c.id]);
      const order = orderPatternFresh(fresh, all, s, ['praeteritum-vollverben'], now);
      expect(order[0]!.id).toBe(cards[1]!.id);
    }
  });
});
