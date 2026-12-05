import { describe, expect, test } from 'bun:test';
import { eligibleTrainingSets, resumedQueueIsEligible } from '../src/lib/training';
import { eligibleFreshCards, planReview } from '../src/lib/decks';
import type { TopicContext, TopicNode } from '../src/lib/mastery';
import { familiesWithinReach, reachedLevel, type LevelDoor } from '../src/lib/level-gate';
import type { CardDef } from '../src/lib/srs';

const topic: TopicNode = {
  id: 'basis',
  path: '/topics/a1/basis',
  level: 'A1',
  kind: 'grammar',
  title_de: 'Basis',
  title_en: 'Basics',
  title_ru: 'База',
  prerequisites: [],
  exerciseSets: ['a1/basis'],
  vocabIds: ['basis-deck'],
  readingIds: [],
  pretestId: 'a1/basis-pretest',
};
const empty: TopicContext = { attempts: [], cards: {}, topics: {} };

describe('automatic content eligibility', () => {
  test('unread recommended topics and non-training roles stay out', () => {
    const sets = [
      { setId: 'a1/basis', topicId: 'basis', role: 'practice' },
      { setId: 'a1/basis-pretest', topicId: 'basis', role: 'pretest' },
      { setId: 'a1/basis-check', topicId: 'basis', role: 'checkpoint' },
      // `trainableRoles` is an allowlist, so a placement set can never leak into mixed
      // training — pinned here because that guarantee is what lets a whole new role be
      // added without touching training at all.
      { setId: 'a1/placement-a1', topicId: 'basis', role: 'placement' },
      { setId: 'a1/pruefung-a1', topicId: 'basis', role: 'exam-practice' },
    ];
    expect(eligibleTrainingSets(sets, ['basis'], [topic], empty)).toEqual([]);
    expect(
      eligibleTrainingSets(sets, ['basis'], [topic], {
        ...empty,
        topics: { basis: { readAt: 1 } },
      }),
    ).toEqual([sets[0]]);
  });

  test('historically practiced topics remain eligible without readAt', () => {
    const sets = [{ setId: 'a1/basis', topicId: 'basis', role: 'practice' }];
    const ctx: TopicContext = {
      ...empty,
      attempts: [
        { setId: 'a1/basis', itemId: 'i', itemType: 'mc', correct: true, given: 'x', ts: 1 },
      ],
    };
    expect(eligibleTrainingSets(sets, ['basis'], [topic], ctx)).toEqual(sets);
  });

  test('a restored queue is rejected when any set is no longer eligible', () => {
    expect(resumedQueueIsEligible([{ setId: 'a' }], [{ setId: 'a' }])).toBe(true);
    expect(resumedQueueIsEligible([{ setId: 'a' }, { setId: 'b' }], [{ setId: 'a' }])).toBe(false);
  });

  test('fresh cards require an opened owner while due history stays irrelevant', () => {
    const card = (deckId: string): CardDef => ({
      id: `${deckId}::Wort::de-x`,
      deckId,
      dir: 'de-x',
      de: 'Wort',
      en: 'word',
      ru: 'слово',
      exampleDe: 'Ein Wort.',
      exampleEn: 'A word.',
      exampleRu: 'Слово.',
      pos: 'noun',
    });
    expect(
      eligibleFreshCards([card('basis-deck')], ['basis'], [topic], { 'basis-deck': 'A1' }, empty),
    ).toEqual([]);
    expect(
      eligibleFreshCards(
        [card('basis-deck')],
        ['basis'],
        [topic],
        { 'basis-deck': 'A1' },
        { ...empty, topics: { basis: { readAt: 1 } } },
      ),
    ).toHaveLength(1);
    expect(
      eligibleFreshCards(
        [card('unowned')],
        ['basis'],
        [topic],
        { unowned: 'A1' },
        { ...empty, topics: { basis: { readAt: 1 } } },
      ),
    ).toHaveLength(1);
  });
});

/**
 * The level gate: nothing above the learner's reached level is dealt fresh, whatever opened it.
 * Every fixture states the topic levels, the spine order, each topic's pathDone signal
 * (`manual: 'learned'`) and the checkpoint attempts, because `reachedLevel` reads exactly those.
 */
describe('level gate on automatically dealt material', () => {
  const node = (id: string, level: string): TopicNode => ({
    id,
    path: `/topics/${level.toLowerCase()}/${id}`,
    level,
    kind: 'grammar',
    title_de: id,
    title_en: id,
    title_ru: id,
    prerequisites: [],
    exerciseSets: [`${level.toLowerCase()}/${id}`],
    vocabIds: [`${id}-deck`],
    readingIds: [],
  });
  const a2 = node('a2-thema', 'A2');
  const b1 = node('b1-thema', 'B1');
  const b2 = node('b2-thema', 'B2');
  const nodes = [a2, b1, b2];
  const spine = nodes.map((n) => n.id);
  const deckLevels = { 'a2-thema-deck': 'A2', 'b1-thema-deck': 'B1', 'b2-thema-deck': 'B2' };
  const doors: LevelDoor[] = [
    { level: 'B1', setId: 'b1/checkpoint-b1', items: [{ id: 'k1' }, { id: 'k2' }] },
  ];
  const sets = nodes.map((n) => ({ setId: n.exerciseSets[0], topicId: n.id, role: 'practice' }));
  const card = (deckId: string, de: string): CardDef => ({
    id: `${deckId}::${de}::de-x`,
    deckId,
    dir: 'de-x',
    de,
    en: 'word',
    ru: 'слово',
    exampleDe: 'Ein Wort.',
    exampleEn: 'A word.',
    exampleRu: 'Слово.',
    pos: 'noun',
  });
  const fresh = [
    card('a2-thema-deck', 'A'),
    card('b1-thema-deck', 'B'),
    card('b2-thema-deck', 'C'),
  ];
  const decksOf = (cards: CardDef[]) => cards.map((c) => c.deckId);
  const setsOf = (out: { setId: string }[]) => out.map((s) => s.setId);
  const graded = {
    due: new Date(Date.now() - 86_400_000).toISOString(),
    stability: 1,
    difficulty: 5,
    elapsed_days: 1,
    scheduled_days: 1,
    learning_steps: 0,
    reps: 2,
    lapses: 0,
    state: 2,
  };
  const attempt = (setId: string, itemId: string) => ({
    setId,
    itemId,
    itemType: 'mc',
    correct: true,
    given: 'x',
    ts: 1,
  });
  /**
   * The learner the gate exists for: every A2 and B1 lesson behind them, so the next lesson is
   * B2; the B2 page opened, one B2 item answered in the session, one B2 card graded.
   */
  const atB2sDoor = (extra: Partial<TopicContext> = {}): TopicContext => ({
    attempts: [attempt('b2/b2-thema', 'i'), ...(extra.attempts ?? [])],
    cards: { 'b2-thema-deck::Alt::de-x': graded },
    topics: {
      'a2-thema': { readAt: 1, manual: 'learned' },
      'b1-thema': { readAt: 1, manual: 'learned' },
      'b2-thema': { readAt: 1 },
      ...extra.topics,
    },
  });

  test('finishing the B1 path is not reaching B2: an opened, practised B2 topic deals nothing', () => {
    const ctx = atB2sDoor();
    expect(reachedLevel({ spine, nodes, doors }, ctx)).toBe('B1');
    expect(setsOf(eligibleTrainingSets(sets, spine, nodes, ctx, { doors }))).toEqual([
      'a2/a2-thema',
      'b1/b1-thema',
    ]);
    expect(decksOf(eligibleFreshCards(fresh, spine, nodes, deckLevels, ctx, { doors }))).toEqual([
      'a2-thema-deck',
      'b1-thema-deck',
    ]);
  });

  test('a B2 card already graded stays due: the gate holds back fresh cards only', () => {
    const ctx = atB2sDoor();
    const alt = card('b2-thema-deck', 'Alt');
    const plan = planReview([alt, ...fresh], { spine, nodes, deckLevels, doors }, ctx);
    expect(plan.queue.map((c) => c.id)).toContain(alt.id);
    expect(plan.queue.filter((c) => c.deckId === 'b2-thema-deck')).toHaveLength(1);
  });

  test('covering the B1 checkpoint opens B2; part of it does not', () => {
    const partly = atB2sDoor({ attempts: [attempt('b1/checkpoint-b1', 'k1')] });
    expect(reachedLevel({ spine, nodes, doors }, partly)).toBe('B1');
    const covered = atB2sDoor({
      attempts: [attempt('b1/checkpoint-b1', 'k1'), attempt('b1/checkpoint-b1', 'k2')],
    });
    expect(reachedLevel({ spine, nodes, doors }, covered)).toBe('B2');
    expect(setsOf(eligibleTrainingSets(sets, spine, nodes, covered, { doors }))).toContain(
      'b2/b2-thema',
    );
    expect(
      decksOf(eligibleFreshCards(fresh, spine, nodes, deckLevels, covered, { doors })),
    ).toContain('b2-thema-deck');
  });

  test('a B2 topic put behind the learner opens B2 without the checkpoint', () => {
    const ctx = atB2sDoor({ topics: { 'b2-thema': { readAt: 1, manual: 'learned' } } });
    expect(reachedLevel({ spine, nodes, doors }, ctx)).toBe('B2');
  });

  test('a goal whose route reaches B2 opens B2', () => {
    const ctx = atB2sDoor();
    const goal = { topicId: 'b2-thema', setAt: 1 };
    expect(reachedLevel({ spine, nodes, doors, goal }, ctx)).toBe('B2');
    expect(setsOf(eligibleTrainingSets(sets, spine, nodes, ctx, { doors, goal }))).toContain(
      'b2/b2-thema',
    );
  });

  test('a leftover lower-level topic does not lock the level the learner is working through', () => {
    const ctx = atB2sDoor({ topics: { 'a2-thema': { readAt: 1 } } });
    expect(reachedLevel({ spine, nodes, doors }, ctx)).toBe('B1');
    expect(setsOf(eligibleTrainingSets(sets, spine, nodes, ctx, { doors }))).toContain(
      'b1/b1-thema',
    );
  });

  test('the first level is always open', () => {
    const ctx: TopicContext = { attempts: [], cards: {}, topics: {} };
    expect(reachedLevel({ spine: ['basis'], nodes: [topic], doors: [] }, ctx)).toBe('A1');
  });

  test('a probe above the reached level waits with its level', () => {
    const families = [{ topicId: 'b1-thema' }, { topicId: 'b2-thema' }];
    expect(familiesWithinReach(families, nodes, 'B1')).toEqual([{ topicId: 'b1-thema' }]);
    expect(familiesWithinReach(families, nodes, 'B2')).toEqual(families);
  });
});
