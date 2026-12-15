/**
 * Formen cards — the first pattern-card family (docs/adrs/0029-pattern-cards-are-a-second-card-family.md).
 *
 * Four contracts, each silent when broken:
 *  - `buildDeck` emits a Formen card exactly for a produced noun with a real plural and a verb
 *    with an authored Präteritum, and the card carries nothing that prints its answers;
 *  - the multi-part check grades every part by the production card's rules, so an umlaut
 *    substitute or a missing article fails its part, and one failed part fails the card;
 *  - `planReview` never deals a pattern card into a vocabulary queue, never spends the
 *    vocabulary new-card ration on one, and keeps a word's Formen card unfresh until the word's
 *    production card has been graded;
 *  - the schema demands `praeteritum` of exactly the strong and mixed verbs.
 *
 * Every fixture states the fields its assertion reads; nothing here reads the live corpus.
 */
import { describe, expect, test } from 'bun:test';
import { vocabEntrySchema, needsPraeteritum, type VocabEntry } from '@da/schema';
import { buildDeck, gradeCard, introducedToday, Rating, type CardDef } from '../src/lib/srs';
import { checkFormen, formenSummary } from '../src/lib/typing';
import {
  DAILY_NEW_CARDS,
  PATTERN_DAILY_NEW_CARDS,
  planReview,
  type ReviewContext,
  type ReviewGate,
} from '../src/lib/decks';
import type { TopicNode } from '../src/lib/mastery';
import type { StoredCard } from '../src/lib/store';

/** A built entry as the schema hands it over (defaults applied), with the fields under test. */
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

const buch = entry({ de: 'Buch', pos: 'noun', gender: 'n', plural: 'die Bücher' });
const fahren = entry({
  de: 'fahren',
  pos: 'verb',
  praesens_3sg: 'fährt',
  praeteritum: 'fuhr',
  partizip2: 'gefahren',
  aux: 'sein',
});

describe('buildDeck: the Formen card', () => {
  test('a noun with a plural gets one: the plural with its article, as stored', () => {
    const formen = buildDeck('d', [buch]).find((c) => c.dir === 'formen');
    expect(formen?.id).toBe('d::Buch::formen');
    expect(formen?.forms).toEqual([{ key: 'plural', answer: 'die Bücher' }]);
  });

  test('a strong verb gets three parts: Präsens, Präteritum, Perfekt with its auxiliary', () => {
    const formen = buildDeck('d', [fahren]).find((c) => c.dir === 'formen');
    expect(formen?.forms).toEqual([
      { key: 'praesens', answer: 'fährt' },
      { key: 'praeteritum', answer: 'fuhr' },
      { key: 'perfekt', answer: 'ist gefahren' },
    ]);
  });

  test('haben/sein accepts either auxiliary', () => {
    const stossen = entry({
      de: 'stoßen',
      pos: 'verb',
      praesens_3sg: 'stößt',
      praeteritum: 'stieß',
      partizip2: 'gestoßen',
      aux: 'haben/sein',
    });
    const perfekt = buildDeck('d', [stossen])
      .find((c) => c.dir === 'formen')
      ?.forms?.find((p) => p.key === 'perfekt');
    expect(perfekt).toEqual({ key: 'perfekt', answer: 'hat gestoßen', accept: ['ist gestoßen'] });
  });

  test('none for a `—` plural, a weak verb without praeteritum, or a recognition-only entry', () => {
    const leute = entry({ de: 'Obst', pos: 'noun', gender: 'n', plural: '—' });
    const machen = entry({
      de: 'machen',
      pos: 'verb',
      praesens_3sg: 'macht',
      partizip2: 'gemacht',
      aux: 'haben',
    });
    const rare = entry({
      de: 'Gleis',
      pos: 'noun',
      gender: 'n',
      plural: 'die Gleise',
      cards: 'recognition',
    });
    const cards = buildDeck('d', [leute, machen, rare]);
    expect(cards.filter((c) => c.dir === 'formen')).toEqual([]);
    expect(cards.map((c) => c.id)).toEqual([
      'd::Obst::de-x',
      'd::Obst::x-de',
      'd::machen::de-x',
      'd::machen::x-de',
      'd::Gleis::de-x',
    ]);
  });

  test('the card prints no answer: no deDetail, accept, note or Lautschrift', () => {
    const formen = buildDeck('d', [fahren]).find((c) => c.dir === 'formen')!;
    expect(formen.deDetail).toBeUndefined();
    expect(formen.accept).toBeUndefined();
    expect(formen.note).toBeUndefined();
    expect(formen.ipa).toBeUndefined();
    // the vocabulary cards keep the forms line they always had
    expect(buildDeck('d', [fahren])[0].deDetail).toBe('er/sie fährt · ist gefahren');
  });
});

describe('checkFormen', () => {
  const verb = buildDeck('d', [fahren]).find((c) => c.dir === 'formen')!.forms!;
  const noun = buildDeck('d', [buch]).find((c) => c.dir === 'formen')!.forms!;

  test('all parts right passes; punctuation and spacing are not graded', () => {
    const v = checkFormen(['fährt', ' fuhr. ', 'ist  gefahren'], verb);
    expect(v.pass).toBe(true);
    expect(formenSummary(v)).toEqual({ kind: 'correct' });
  });

  test('one wrong part fails the card and names that part alone', () => {
    const v = checkFormen(['fährt', 'fahrte', 'ist gefahren'], verb);
    expect(v.pass).toBe(false);
    expect(v.parts.map((p) => p.kind)).toEqual(['correct', 'wrong', 'correct']);
    expect(formenSummary(v)).toEqual({ kind: 'wrong' });
  });

  test('an umlaut substitute is a near miss on its part, never a pass', () => {
    const v = checkFormen(['faehrt', 'fuhr', 'ist gefahren'], verb);
    expect(v.pass).toBe(false);
    expect(v.parts.map((p) => p.kind)).toEqual(['umlaut', 'correct', 'correct']);
    // every failed part nearly right → the retry rule's longer gap
    expect(formenSummary(v).kind).toBe('umlaut');
  });

  test('the wrong auxiliary is a wrong Perfekt', () => {
    expect(checkFormen(['fährt', 'fuhr', 'hat gefahren'], verb).parts[2].kind).toBe('wrong');
  });

  test('a plural needs its article', () => {
    expect(checkFormen(['die Bücher'], noun).pass).toBe(true);
    expect(checkFormen(['Bücher'], noun).parts[0]).toMatchObject({
      kind: 'article',
      givenArticle: null,
    });
    expect(checkFormen(['die Buecher'], noun).parts[0].kind).toBe('umlaut');
  });

  test('an accepted alternative passes', () => {
    const parts = [{ key: 'perfekt', answer: 'hat gestoßen', accept: ['ist gestoßen'] }];
    expect(checkFormen(['ist gestoßen'], parts).pass).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// planReview: the pattern family
// ---------------------------------------------------------------------------

const node: TopicNode = {
  id: 'basis',
  path: '/topics/a1/basis',
  level: 'A1',
  kind: 'grammar',
  title_de: 'basis',
  title_en: 'basis',
  title_ru: 'basis',
  prerequisites: [],
  exerciseSets: ['a1/basis'],
  vocabIds: ['deck'],
  readingIds: [],
  pretestId: 'a1/basis-pretest',
};
const gate: ReviewGate = { spine: ['basis'], nodes: [node], deckLevels: { deck: 'A1' }, doors: [] };
const ctx = (cards: Record<string, StoredCard>): ReviewContext => ({
  attempts: [],
  cards,
  topics: { basis: { readAt: 1 } },
});

/** `n` nouns, each with its three cards: recognition, production, Formen. */
function nouns(n: number, prefix = 'Wort'): CardDef[] {
  return buildDeck(
    'deck',
    Array.from({ length: n }, (_, i) =>
      entry({ de: `${prefix}${i}`, pos: 'noun', gender: 'n', plural: `die ${prefix}${i}e` }),
    ),
  );
}

/** A state graded once, now: started, introduced today, not due. */
const gradedToday = (now: Date): StoredCard => gradeCard(undefined, Rating.Good, now);

/** A state introduced on an earlier day that is due now. */
const dueOld = (now: Date): StoredCard => ({
  ...gradeCard(undefined, Rating.Good, new Date(now.getTime() - 10 * 86_400_000)),
  due: new Date(now.getTime() - 86_400_000).toISOString(),
});

describe('planReview: pattern cards are their own family', () => {
  const now = new Date('2026-12-15T12:00:00');

  test('a vocabulary queue never deals a Formen card, fresh or due', () => {
    const cards = nouns(3);
    const formenDue = cards.find((c) => c.dir === 'formen')!;
    const plan = planReview(cards, gate, ctx({ [formenDue.id]: dueOld(now) }), { now });
    expect(plan.queue.length).toBeGreaterThan(0);
    expect(plan.queue.every((c) => c.dir !== 'formen')).toBe(true);
    // the default and the explicit family are the same queue rule
    const explicit = planReview(cards, gate, ctx({ [formenDue.id]: dueOld(now) }), {
      now,
      family: 'vocab',
    });
    expect(explicit.dueCount).toBe(plan.dueCount);
    expect(explicit.freshCount).toBe(plan.freshCount);
  });

  test('a pattern queue deals Formen cards only, due ones whatever their word', () => {
    const cards = nouns(2);
    const formen = cards.filter((c) => c.dir === 'formen');
    const plan = planReview(cards, gate, ctx({ [formen[0].id]: dueOld(now) }), {
      now,
      family: 'pattern',
    });
    expect(plan.queue.map((c) => c.id)).toEqual([formen[0].id]);
    expect(plan.dueCount).toBe(1);
  });

  test("a Formen card stays unfresh until its word's production card is graded", () => {
    const cards = nouns(2);
    const [w0, w1] = ['Wort0', 'Wort1'];
    // Wort0: only the recognition card is started — not enough. Wort1: production started.
    const states = {
      [`deck::${w0}::de-x`]: gradedToday(now),
      [`deck::${w1}::x-de`]: gradedToday(now),
    };
    const plan = planReview(cards, gate, ctx(states), { now, family: 'pattern' });
    expect(plan.queue.map((c) => c.id)).toEqual([`deck::${w1}::formen`]);
  });

  test('new pattern cards have their own ration and never spend the vocabulary one', () => {
    const cards = nouns(40);
    // Today: the whole vocabulary ration spent on production cards of words 0..14.
    const states: Record<string, StoredCard> = {};
    for (let i = 0; i < DAILY_NEW_CARDS; i++) states[`deck::Wort${i}::x-de`] = gradedToday(now);
    expect(introducedToday(states, now, 'vocab')).toBe(DAILY_NEW_CARDS);

    const vocab = planReview(cards, gate, ctx(states), { now });
    expect(vocab.freshCount).toBe(0);
    const pattern = planReview(cards, gate, ctx(states), { now, family: 'pattern' });
    expect(pattern.freshCount).toBe(PATTERN_DAILY_NEW_CARDS);
    expect(pattern.queue.every((c) => c.dir === 'formen')).toBe(true);

    // And the reverse: a day's pattern ration spent leaves the vocabulary ration whole.
    const patternSpent: Record<string, StoredCard> = {};
    for (let i = 0; i < PATTERN_DAILY_NEW_CARDS; i++) {
      patternSpent[`deck::Wort${i}::x-de`] = dueOld(now);
      patternSpent[`deck::Wort${i}::formen`] = gradedToday(now);
    }
    expect(introducedToday(patternSpent, now, 'vocab')).toBe(0);
    expect(planReview(cards, gate, ctx(patternSpent), { now, family: 'pattern' }).freshCount).toBe(
      0,
    );
    expect(planReview(cards, gate, ctx(patternSpent), { now }).freshCount).toBe(DAILY_NEW_CARDS);
  });
});

describe('needsPraeteritum and the schema rule', () => {
  test('strong by Partizip II, mixed and modal by the closed list, prefixes included', () => {
    expect(needsPraeteritum({ de: 'fahren', partizip2: 'gefahren', praesens_3sg: 'fährt' })).toBe(
      true,
    );
    expect(
      needsPraeteritum({ de: 'verbringen', partizip2: 'verbracht', praesens_3sg: 'verbringt' }),
    ).toBe(true);
    expect(
      needsPraeteritum({ de: 'anerkennen', partizip2: 'anerkannt', praesens_3sg: 'erkennt an' }),
    ).toBe(true);
    expect(needsPraeteritum({ de: 'wehtun', partizip2: 'wehgetan', praesens_3sg: 'tut weh' })).toBe(
      true,
    );
    expect(needsPraeteritum({ de: 'können', partizip2: 'gekonnt', praesens_3sg: 'kann' })).toBe(
      true,
    );
    // `t` + `rennen` is not a prefixed rennen
    expect(needsPraeteritum({ de: 'trennen', partizip2: 'getrennt', praesens_3sg: 'trennt' })).toBe(
      false,
    );
    expect(needsPraeteritum({ de: 'machen', partizip2: 'gemacht', praesens_3sg: 'macht' })).toBe(
      false,
    );
  });

  test('a strong verb without praeteritum is rejected; a noun with one is rejected', () => {
    const base = {
      en: 'gloss',
      ru: 'глосса',
      example_de: 'Ein Satz.',
      example_en: 'A sentence.',
      example_ru: 'Предложение.',
    };
    const issues = (raw: object) => {
      const result = vocabEntrySchema.safeParse(raw);
      return result.success ? [] : result.error.issues.map((issue) => issue.message);
    };
    const fahrenRaw = {
      ...base,
      de: 'fahren',
      ipa: 'ˈfaːʁən',
      pos: 'verb',
      praesens_3sg: 'fährt',
      partizip2: 'gefahren',
      aux: 'sein',
    };
    expect(issues(fahrenRaw)).toEqual([
      'verb "fahren" is strong or mixed (Partizip II "gefahren") and must declare praeteritum ' +
        '(er/sie form, laid out like praesens_3sg)',
    ]);
    expect(issues({ ...fahrenRaw, praeteritum: 'fuhr' })).toEqual([]);
    expect(
      issues({
        ...base,
        de: 'Buch',
        ipa: 'ˈbuːx',
        pos: 'noun',
        gender: 'n',
        plural: 'die Bücher',
        praeteritum: 'buchte',
      }),
    ).toEqual(['"Buch" is not a verb but has praeteritum']);
  });
});

describe('forms_accept: second standard forms', () => {
  test('a plural alternate is accepted beside the main plural, never as the answer', () => {
    const pizza = entry({
      de: 'Pizza',
      pos: 'noun',
      gender: 'f',
      plural: 'die Pizzas',
      forms_accept: { plural: ['die Pizzen'] },
    });
    const parts = buildDeck('d', [pizza]).find((c) => c.dir === 'formen')!.forms!;
    expect(parts).toEqual([{ key: 'plural', answer: 'die Pizzas', accept: ['die Pizzen'] }]);
    expect(checkFormen(['die Pizzen'], parts).pass).toBe(true);
    expect(checkFormen(['die Pizzas'], parts).pass).toBe(true);
    expect(checkFormen(['Pizzen'], parts).pass).toBe(false);
  });

  test('verb alternates feed their parts; the Perfekt crosses auxiliaries with participles', () => {
    const senden = entry({
      de: 'senden',
      pos: 'verb',
      praesens_3sg: 'sendet',
      praeteritum: 'sendete',
      partizip2: 'gesendet',
      aux: 'haben',
      forms_accept: { praeteritum: ['sandte'], partizip2: ['gesandt'] },
    });
    const parts = buildDeck('d', [senden]).find((c) => c.dir === 'formen')!.forms!;
    expect(parts[1]).toEqual({ key: 'praeteritum', answer: 'sendete', accept: ['sandte'] });
    expect(parts[2]).toEqual({ key: 'perfekt', answer: 'hat gesendet', accept: ['hat gesandt'] });
    expect(checkFormen(['sendet', 'sandte', 'hat gesandt'], parts).pass).toBe(true);

    const schwimmen = entry({
      de: 'schwimmen',
      pos: 'verb',
      praesens_3sg: 'schwimmt',
      praeteritum: 'schwamm',
      partizip2: 'geschwommen',
      aux: 'sein',
      forms_accept: { aux: ['haben'] },
    });
    const perfekt = buildDeck('d', [schwimmen]).find((c) => c.dir === 'formen')!.forms![2];
    expect(perfekt).toEqual({
      key: 'perfekt',
      answer: 'ist geschwommen',
      accept: ['hat geschwommen'],
    });
  });

  test('the schema rules: no form of its own, no article, a repeated main form, recognition', () => {
    const base = {
      en: 'gloss',
      ru: 'глосса',
      example_de: 'Ein Satz.',
      example_en: 'A sentence.',
      example_ru: 'Предложение.',
    };
    const issues = (raw: object) => {
      const result = vocabEntrySchema.safeParse(raw);
      return result.success ? [] : result.error.issues.map((issue) => issue.message);
    };
    const pizza = {
      ...base,
      de: 'Pizza',
      ipa: 'ˈpɪtsa',
      pos: 'noun',
      gender: 'f',
      plural: 'die Pizzas',
    };
    expect(issues({ ...pizza, forms_accept: { plural: ['die Pizzen'] } })).toEqual([]);
    expect(issues({ ...pizza, forms_accept: { plural: ['Pizzen'] } })).toEqual([
      '"Pizza" forms_accept.plural "Pizzen" must carry its article, as plural does',
    ]);
    expect(issues({ ...pizza, forms_accept: { plural: ['die Pizzas'] } })).toEqual([
      '"Pizza" forms_accept.plural repeats the main form "die Pizzas"',
    ]);
    expect(issues({ ...pizza, plural: '—', forms_accept: { plural: ['die Pizzen'] } })).toEqual([
      '"Pizza" has forms_accept.plural but no plural of its own to stand beside',
    ]);
    expect(
      issues({ ...pizza, cards: 'recognition', forms_accept: { plural: ['die Pizzen'] } }),
    ).toEqual(['"Pizza" is cards: recognition but declares forms_accept — it has no Formen card']);
    const stossen = {
      ...base,
      de: 'stoßen',
      ipa: 'ˈʃtoːsn̩',
      pos: 'verb',
      praesens_3sg: 'stößt',
      praeteritum: 'stieß',
      partizip2: 'gestoßen',
      aux: 'haben/sein',
    };
    expect(issues({ ...stossen, forms_accept: { aux: ['sein'] } })).toEqual([
      '"stoßen" has forms_accept.aux but no aux of its own to stand beside',
    ]);
  });
});
