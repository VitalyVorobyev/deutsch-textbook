/**
 * Muster cards: authored patterns (Rektion, Kollokation, Redemittel) typed into the gap of a
 * sentence frame, one production card per entry in the pattern family (ADR 0029).
 *
 * Every fixture states the fields its assertion reads: a deck's id and kind, each entry's id,
 * level and frames, each card state's reps and dates, the gate's topics with their level and
 * the `manual` flag that opens a level. No assertion reads content/muster/.
 */
import { describe, expect, test } from 'bun:test';
import { musterFileSchema, type MusterFile, type VocabEntry } from '@da/schema';
import {
  buildDeck,
  buildMusterDeck,
  cardIdFamily,
  directionFamily,
  gradeCard,
  introducedToday,
  musterFrameIndex,
  Rating,
  type CardDef,
} from '../src/lib/srs';
import {
  DAILY_NEW_CARDS,
  PATTERN_DAILY_NEW_CARDS,
  planReview,
  type ReviewContext,
  type ReviewGate,
} from '../src/lib/decks';
import { checkMuster, gapOpensSentence, rektionTwins } from '../src/lib/typing';
import { orderPatternFresh } from '../src/lib/pattern-pacing';
import type { TopicNode } from '../src/lib/mastery';
import type { StoredCard, TopicState } from '../src/lib/store';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const frame = (de: string, answer: string, accept?: string[]) => ({
  de,
  answer,
  ...(accept ? { accept } : {}),
  en: 'meaning',
  ru: 'значение',
});

/** A deck of `n` entries of one kind and level, two frames each. */
function deck(
  id: string,
  kind: MusterFile['kind'],
  levels: Array<'A1' | 'A2' | 'B1' | 'B2'>,
): MusterFile {
  return {
    id,
    kind,
    title_de: id,
    title_en: id,
    title_ru: id,
    entries: levels.map((level, i) => ({
      id: `${kind}-${i}`,
      de: `Muster ${i}`,
      level,
      en: 'gloss',
      ru: 'глосса',
      frames: [frame('Ich warte ___ Bus.', 'auf den'), frame('Wir warten ___ Zug.', 'auf den')],
    })),
  };
}

/** `n` nouns with a plural: recognition, production and Formen cards each. */
function nouns(n: number): CardDef[] {
  return buildDeck(
    'woerter',
    Array.from({ length: n }, (_, i): VocabEntry => ({
      de: `Wort${i}`,
      pos: 'noun',
      gender: 'n',
      plural: `die Wort${i}e`,
      en: 'gloss',
      ru: 'глосса',
      example_de: 'Ein Satz.',
      example_en: 'A sentence.',
      example_ru: 'Предложение.',
      accept: [],
      cards: 'both',
    })),
  );
}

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
  vocabIds: id === 'a1-basis' ? ['woerter'] : [],
  readingIds: [],
  pretestId: `${level.toLowerCase()}/${id}-pretest`,
});
const nodes = [topic('a1-basis', 'A1'), topic('a2-basis', 'A2'), topic('b1-basis', 'B1')];
const gate: ReviewGate = {
  spine: nodes.map((n) => n.id),
  nodes,
  deckLevels: { woerter: 'A1' },
  doors: [],
};
/** The A1 topic read; `learned` marks topics the learner self-rated, which opens their level. */
const ctx = (cards: Record<string, StoredCard>, learned: string[] = []): ReviewContext => ({
  attempts: [],
  cards,
  topics: Object.fromEntries([
    ['a1-basis', { readAt: 1 } as TopicState],
    ...learned.map((id): [string, TopicState] => [id, { readAt: 1, manual: 'learned' }]),
  ]),
});

const now = new Date('2026-12-15T12:00:00');
const day = 86_400_000;
const gradedToday = (): StoredCard => gradeCard(undefined, Rating.Good, now);
const dueOld = (): StoredCard => ({
  ...gradeCard(undefined, Rating.Good, new Date(now.getTime() - 10 * day)),
  due: new Date(now.getTime() - day).toISOString(),
});

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

describe('musterFileSchema', () => {
  const valid = (): MusterFile => deck('muster-test', 'rektion', ['A2']);
  const issues = (data: unknown) => {
    const result = musterFileSchema.safeParse(data);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };

  test('a well-formed deck passes', () => {
    expect(issues(valid())).toEqual([]);
  });

  test('every authored level is a Muster level, B2 included', () => {
    expect(issues(deck('muster-test', 'redemittel', ['A1', 'A2', 'B1', 'B2']))).toEqual([]);
  });

  test('a frame has exactly one ___ gap: none, two and a four-underscore typo fail', () => {
    for (const de of ['Ich warte auf den Bus.', 'Ich ___ auf ___ Bus.', 'Ich warte ____ Bus.']) {
      const d = valid();
      d.entries[0].frames[0].de = de;
      expect(issues(d).join('\n')).toContain('exactly one ___ gap');
    }
  });

  test('an entry has two or three frames', () => {
    const one = valid();
    one.entries[0].frames = one.entries[0].frames.slice(0, 1);
    expect(issues(one).length).toBeGreaterThan(0);
    const four = valid();
    four.entries[0].frames = [...four.entries[0].frames, ...four.entries[0].frames];
    expect(issues(four).length).toBeGreaterThan(0);
    const three = valid();
    three.entries[0].frames.push(frame('Er wartet ___ Brief.', 'auf den'));
    expect(issues(three)).toEqual([]);
  });

  test('entry ids are unique in a deck', () => {
    const d = deck('muster-test', 'rektion', ['A2', 'A2']);
    d.entries[1].id = d.entries[0].id;
    expect(issues(d).join('\n')).toContain('duplicate entry id');
  });

  test('answer and accept are non-empty and never list a filling twice', () => {
    const blank = valid();
    blank.entries[0].frames[0].answer = '  ';
    expect(issues(blank).length).toBeGreaterThan(0);
    const emptyAlt = valid();
    emptyAlt.entries[0].frames[0].accept = [''];
    expect(issues(emptyAlt).length).toBeGreaterThan(0);
    const twice = valid();
    twice.entries[0].frames[0].accept = ['auf den'];
    expect(issues(twice).join('\n')).toContain('twice');
  });

  test('handlung only on kind redemittel', () => {
    const rektion = valid();
    rektion.entries[0].handlung = 'vorschlag-machen';
    expect(issues(rektion).join('\n')).toContain('redemittel only');
    const redemittel = deck('muster-test', 'redemittel', ['A2']);
    redemittel.entries[0].handlung = 'vorschlag-machen';
    expect(issues(redemittel)).toEqual([]);
  });

  describe('umformung', () => {
    const clause = (from: string, de: string, answer: string, accept?: string[]) => ({
      from,
      ...frame(de, answer, accept),
    });
    const umformung = (): MusterFile => ({
      id: 'muster-test',
      kind: 'umformung',
      title_de: 'Test',
      title_en: 'Test',
      title_ru: 'Test',
      entries: [
        {
          id: 'weil',
          de: '…, weil + Verb am Ende',
          level: 'A2',
          en: 'gloss',
          ru: 'глосса',
          focus: ['nebensatz-verbende'],
          frames: [
            clause(
              'Ich bin krank. Ich bleibe zu Hause.',
              'Ich bleibe zu Hause, weil ___.',
              'ich krank bin',
            ),
            clause('Es regnet. Wir bleiben hier.', 'Wir bleiben hier, weil ___.', 'es regnet', [
              'es heute regnet',
            ]),
          ],
        },
      ],
    });

    test('a well-formed deck passes', () => {
      expect(issues(umformung())).toEqual([]);
    });

    test('every frame needs from; no other kind may carry it', () => {
      const missing = umformung();
      delete missing.entries[0].frames[1].from;
      expect(issues(missing).join('\n')).toContain('frame 2: a frame of kind umformung needs from');
      const rektion = valid();
      rektion.entries[0].frames[0].from = 'Ich warte.';
      expect(issues(rektion).join('\n')).toContain(
        'from belongs to umformung and deklination only',
      );
    });

    test('an entry names at least one focus tag; no other kind may', () => {
      const none = umformung();
      delete none.entries[0].focus;
      expect(issues(none).join('\n')).toContain('names at least one focus tag');
      const empty = umformung();
      empty.entries[0].focus = [];
      expect(issues(empty).length).toBeGreaterThan(0);
      const rektion = valid();
      rektion.entries[0].focus = ['verb-praeposition'];
      expect(issues(rektion).join('\n')).toContain(
        'focus belongs to umformung, deklination, praeposition only',
      );
    });

    test('answer and every accept hold at least two words; other kinds keep one-word fillings', () => {
      const answer = umformung();
      answer.entries[0].frames[0].answer = 'krank';
      expect(issues(answer).join('\n')).toContain('"krank" is under 2 words');
      const alt = umformung();
      alt.entries[0].frames[1].accept = ['regnet'];
      expect(issues(alt).join('\n')).toContain('"regnet" is under 2 words');
      const kollokation = deck('muster-test', 'kollokation', ['A2']);
      kollokation.entries[0].frames[0].answer = 'treffen';
      expect(issues(kollokation)).toEqual([]);
    });
  });

  describe('deklination and praeposition', () => {
    /** A deck of a form kind; `from` is on the frames of deklination alone. */
    const form = (kind: 'deklination' | 'praeposition'): MusterFile => {
      const d = deck('muster-test', kind, ['B2']);
      d.entries[0].focus = ['adjektiv-unbestimmt'];
      if (kind === 'deklination') for (const f of d.entries[0].frames) f.from = 'ein guter Freund';
      return d;
    };

    test('well-formed decks pass', () => {
      expect(issues(form('deklination'))).toEqual([]);
      expect(issues(form('praeposition'))).toEqual([]);
    });

    test('from is required on every deklination frame and refused on a praeposition frame', () => {
      const missing = form('deklination');
      delete missing.entries[0].frames[1].from;
      expect(issues(missing).join('\n')).toContain(
        'frame 2: a frame of kind deklination needs from',
      );
      const extra = form('praeposition');
      extra.entries[0].frames[0].from = 'der Haken';
      expect(issues(extra).join('\n')).toContain('only, not praeposition');
    });

    test('an entry of either kind names at least one focus tag', () => {
      for (const kind of ['deklination', 'praeposition'] as const) {
        const none = form(kind);
        delete none.entries[0].focus;
        expect(issues(none).join('\n')).toContain(
          `an entry of kind ${kind} names at least one focus tag`,
        );
      }
    });

    test('a one-word filling is allowed: the two-word minimum is the clause’s alone', () => {
      const d = form('praeposition');
      d.entries[0].frames[0].answer = 'im';
      expect(issues(d)).toEqual([]);
    });
  });

  test('a misspelt key is an error, not a silently dropped field', () => {
    const d = valid() as unknown as { entries: Array<{ frames: Array<Record<string, unknown>> }> };
    d.entries[0].frames[0].acept = ['auf einen'];
    expect(issues(d).join('\n')).toContain('acept');
  });
});

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

describe('buildMusterDeck', () => {
  test('one production card per entry, id `<deck>::<entry id>::muster`, in the pattern family', () => {
    const cards = buildMusterDeck(deck('muster-rek', 'rektion', ['A2', 'B1']));
    expect(cards.map((c) => c.id)).toEqual([
      'muster-rek::rektion-0::muster',
      'muster-rek::rektion-1::muster',
    ]);
    expect(cards.every((c) => c.dir === 'muster')).toBe(true);
    expect(directionFamily('muster')).toBe('pattern');
    expect(cardIdFamily('muster-rek::rektion-0::muster')).toBe('pattern');
    expect(cardIdFamily('woerter::Wort0::x-de')).toBe('vocab');
    expect(cards[1].muster).toMatchObject({ kind: 'rektion', level: 'B1', order: 1 });
    expect(cards[0].muster?.citation).toBe('Muster 0');
    expect(cards[0].muster?.frames).toHaveLength(2);
  });

  test('an umformung card carries from on every frame and the entry’s focus tags', () => {
    const [card] = buildMusterDeck({
      id: 'muster-umformung',
      kind: 'umformung',
      title_de: 'Test',
      title_en: 'Test',
      title_ru: 'Test',
      entries: [
        {
          id: 'weil',
          de: '…, weil + Verb am Ende',
          level: 'A2',
          en: 'gloss',
          ru: 'глосса',
          focus: ['nebensatz-verbende', 'weil-denn'],
          frames: [
            {
              from: 'Ich bin krank. Ich bleibe.',
              ...frame('Ich bleibe, weil ___.', 'ich krank bin'),
            },
            { from: 'Es regnet. Wir bleiben.', ...frame('Wir bleiben, weil ___.', 'es regnet') },
          ],
        },
      ],
    });
    expect(card!.id).toBe('muster-umformung::weil::muster');
    expect(directionFamily(card!.dir)).toBe('pattern');
    expect(card!.shapes).toEqual(['umformung']);
    expect(card!.focus).toEqual(['nebensatz-verbende', 'weil-denn']);
    expect(card!.muster!.frames.map((f) => f.from)).toEqual([
      'Ich bin krank. Ich bleibe.',
      'Es regnet. Wir bleiben.',
    ]);
    // a kind without the field keeps its frames free of it
    const [plain] = buildMusterDeck(deck('muster-test', 'rektion', ['A2']));
    expect(plain!.muster!.frames.every((f) => !('from' in f))).toBe(true);
    expect('focus' in plain!).toBe(false);
  });

  test('the frame rotates with the review count; a never-graded card shows its first frame', () => {
    expect(musterFrameIndex(undefined, 3)).toBe(0);
    expect([1, 2, 3, 4].map((reps) => musterFrameIndex({ reps }, 3))).toEqual([1, 2, 0, 1]);
    expect(musterFrameIndex({ reps: 5 }, 2)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Grading
// ---------------------------------------------------------------------------

describe('checkMuster', () => {
  test('answer and accept pass; the sentence keeps the authored answer, the rest is "Auch richtig"', () => {
    const f = frame('Ich nehme ___ Kurs teil.', 'am', ['an dem']);
    expect(checkMuster('am', f, 'kollokation').verdict.kind).toBe('correct');
    const alt = checkMuster('an dem', f, 'kollokation');
    expect(alt.verdict.kind).toBe('correct');
    expect(alt.filling).toBe('am');
    expect(alt.alternates).toEqual(['an dem']);
    expect(checkMuster('an den', f, 'kollokation').verdict.kind).toBe('wrong');
  });

  test('a sentence-opening gap does not grade its first capital; nothing else is relaxed', () => {
    const opening = frame('___ sollte man mehr Rad fahren.', 'Meiner Meinung nach');
    expect(gapOpensSentence(opening.de)).toBe(true);
    expect(checkMuster('meiner Meinung nach', opening, 'redemittel').verdict.kind).toBe('correct');
    // the noun inside the filling still needs its capital
    expect(checkMuster('meiner meinung nach', opening, 'redemittel').verdict.kind).toBe('wrong');
    // after a full stop the next sentence opens too
    expect(gapOpensSentence('Es ist spät. ___, morgen ins Kino zu gehen?')).toBe(true);
    // mid-sentence: case is graded as on every typed card
    const inner = frame('Was ist ___ das Problem?', 'deiner Meinung nach');
    expect(gapOpensSentence(inner.de)).toBe(false);
    expect(checkMuster('Deiner Meinung nach', inner, 'redemittel').verdict.kind).toBe('wrong');
    expect(checkMuster('deiner Meinung nach', inner, 'redemittel').verdict.kind).toBe('correct');
  });

  test('an umformung gap is a clause: word order is graded, accept is honoured, no twins apply', () => {
    const f = frame('Ich spreche langsam, damit ___.', 'die Kinder mich verstehen', [
      'mich die Kinder verstehen',
    ]);
    expect(gapOpensSentence(f.de)).toBe(false);
    const right = checkMuster('die Kinder mich verstehen', f, 'umformung');
    expect(right.verdict.kind).toBe('correct');
    expect(right.alternates).toEqual(['mich die Kinder verstehen']);
    const alt = checkMuster('mich die Kinder verstehen', f, 'umformung');
    expect(alt.verdict.kind).toBe('correct');
    expect(alt.filling).toBe('die Kinder mich verstehen');
    // main-clause order after the connector is the error the card trains
    expect(checkMuster('die Kinder verstehen mich', f, 'umformung').verdict.kind).toBe('wrong');
    // punctuation and spacing are not graded, a noun's capital is
    expect(checkMuster(' die  Kinder mich verstehen. ', f, 'umformung').verdict.kind).toBe(
      'correct',
    );
    expect(checkMuster('die kinder mich verstehen', f, 'umformung').verdict.kind).toBe('wrong');
    // a filling that ends in a determiner gets no Rektion twin
    const det = frame('Das ist der Mann, ___.', 'mit dem', []);
    expect(checkMuster('mit einem', det, 'umformung').verdict.kind).toBe('wrong');
    expect(checkMuster('mit einem', det, 'rektion').verdict.kind).toBe('correct');
  });

  test('a deklination or praeposition gap forgives no ending and no other article', () => {
    const phrase = frame('Ich fahre mit ___ in den Urlaub.', 'einem guten Freund');
    expect(checkMuster('einem guten Freund', phrase, 'deklination').verdict.kind).toBe('correct');
    for (const wrong of ['einem guter Freund', 'einen guten Freund', 'dem guten Freund'])
      expect(checkMuster(wrong, phrase, 'deklination').verdict.kind).toBe('wrong');
    const place = frame('Häng die Jacke bitte ___ Haken.', 'an den');
    expect(checkMuster('an den', place, 'praeposition').verdict.kind).toBe('correct');
    // the case, and the determiner a Rektion gap would forgive
    for (const wrong of ['an dem', 'an einen'])
      expect(checkMuster(wrong, place, 'praeposition').verdict.kind).toBe('wrong');
    // a contraction and its full form are two authored fillings
    const fused = frame('Wir treffen uns ___ Bahnhof.', 'am', ['an dem']);
    expect(checkMuster('an dem', fused, 'praeposition').verdict.kind).toBe('correct');
  });

  test('an umlaut substitute is a near miss, never a pass', () => {
    const f = frame('Danke ___ die Hilfe.', 'für');
    expect(checkMuster('fuer', f, 'rektion').verdict.kind).toBe('umlaut');
    expect(checkMuster('für', f, 'rektion').verdict.kind).toBe('correct');
  });

  describe('rektion: the determiner is not graded, the preposition and case are', () => {
    test('a twin of each ending class passes', () => {
      const cases: Array<[string, string]> = [
        ['auf den', 'auf deinen'], // -en
        ['mit dem', 'mit einem'], // -em
        ['an der', 'an dieser'], // -er
        ['für die', 'für eure'], // -e
        ['auf das', 'auf mein'], // neuter, no ending on an ein-word
        ['auf ein', 'auf das'], // the reverse: an authored ein-word accepts the article
        ['auf ein', 'auf jedes'],
      ];
      for (const [answer, given] of cases) {
        const result = checkMuster(given, frame('Wir ___ Haus.', answer), 'rektion');
        expect([answer, given, result.verdict.kind]).toEqual([answer, given, 'correct']);
        // the sentence keeps the authored answer; the learner's own filling is "Auch richtig"
        expect(result.filling).toBe(answer);
        expect(result.alternates[0]).toBe(given);
      }
    });

    test('another case or another preposition is wrong', () => {
      const f = frame('Ich warte ___ Bus.', 'auf den');
      expect(checkMuster('auf dem', f, 'rektion').verdict.kind).toBe('wrong');
      expect(checkMuster('auf einem', f, 'rektion').verdict.kind).toBe('wrong');
      expect(checkMuster('für den', f, 'rektion').verdict.kind).toBe('wrong');
      expect(
        checkMuster('einem', frame('Hast du ___ Vermieter angerufen?', 'den'), 'rektion').verdict
          .kind,
      ).toBe('wrong');
      expect(
        checkMuster('deinen', frame('Hast du ___ Vermieter angerufen?', 'den'), 'rektion').verdict
          .kind,
      ).toBe('correct');
    });

    test('a pronoun answer has no twins', () => {
      expect(rektionTwins('auf mich')).toEqual([]);
      expect(rektionTwins('mit ihr')).toEqual([]);
      expect(
        checkMuster('auf den', frame('Wartest du ___?', 'auf mich'), 'rektion').verdict.kind,
      ).toBe('wrong');
    });

    test('a fused answer accepts its unfused form and that form’s twins, not the reverse', () => {
      const fused = frame('Er kommt ___ Arzt.', 'vom');
      for (const given of ['von dem', 'von einem', 'von meinem'])
        expect(checkMuster(given, fused, 'rektion').verdict.kind).toBe('correct');
      expect(checkMuster('von den', fused, 'rektion').verdict.kind).toBe('wrong');
      expect(rektionTwins('zur')).toContain('zu einer');
      // an authored unfused form does not accept the fused one by itself
      expect(
        checkMuster('vom', frame('Er kommt ___ Arzt.', 'von dem'), 'rektion').verdict.kind,
      ).toBe('wrong');
    });

    test('Kollokation and Redemittel match answer and accept alone', () => {
      const f = frame('Ich warte ___ Bus.', 'auf den');
      expect(checkMuster('auf einen', f, 'kollokation').verdict.kind).toBe('wrong');
      expect(checkMuster('auf einen', f, 'redemittel').verdict.kind).toBe('wrong');
      expect(checkMuster('auf einen', f, 'rektion').verdict.kind).toBe('correct');
    });
  });
});

// ---------------------------------------------------------------------------
// The queue
// ---------------------------------------------------------------------------

describe('planReview: Muster cards in the pattern family', () => {
  const muster = [
    ...buildMusterDeck(deck('muster-rek', 'rektion', ['A1', 'A1', 'A1'])),
    ...buildMusterDeck(deck('muster-kol', 'kollokation', ['A1', 'A1', 'A1'])),
    ...buildMusterDeck(deck('muster-red', 'redemittel', ['A1', 'A1', 'A1'])),
  ];

  test('a vocabulary queue never deals a Muster card, fresh or due', () => {
    const cards = [...nouns(3), ...muster];
    const plan = planReview(cards, gate, ctx({ [muster[0].id]: dueOld() }), { now });
    expect(plan.queue.length).toBeGreaterThan(0);
    expect(plan.queue.every((c) => c.dir !== 'muster')).toBe(true);
  });

  test('Muster cards introduced today spend the pattern ration, never the vocabulary one', () => {
    const cards = [...nouns(40), ...muster];
    const states: Record<string, StoredCard> = {};
    for (const card of muster.slice(0, PATTERN_DAILY_NEW_CARDS)) states[card.id] = gradedToday();
    expect(introducedToday(states, now, 'pattern')).toBe(PATTERN_DAILY_NEW_CARDS);
    expect(introducedToday(states, now, 'vocab')).toBe(0);
    expect(planReview(cards, gate, ctx(states), { now }).freshCount).toBe(DAILY_NEW_CARDS);
    expect(planReview(cards, gate, ctx(states), { now, family: 'pattern' }).freshCount).toBe(0);
  });

  test('a Muster card needs no graded word; a due one comes first', () => {
    const plan = planReview(muster, gate, ctx({ [muster[4].id]: dueOld() }), {
      now,
      family: 'pattern',
    });
    expect(plan.queue[0].id).toBe(muster[4].id);
    expect(plan.dueCount).toBe(1);
    expect(plan.freshCount).toBe(PATTERN_DAILY_NEW_CARDS);
  });

  test('fresh pattern cards rotate across the kinds, so hundreds of Formen starve none', () => {
    const words = nouns(200);
    // Every word's production card graded on an earlier day: 200 Formen cards are eligible.
    const states: Record<string, StoredCard> = {};
    for (const card of words.filter((c) => c.dir === 'x-de')) states[card.id] = dueOld();
    const plan = planReview([...words, ...muster], gate, ctx(states), {
      now,
      family: 'pattern',
      maxDue: 0,
    });
    const fresh = plan.queue.filter((c) => !states[c.id]);
    expect(fresh).toHaveLength(PATTERN_DAILY_NEW_CARDS);
    // No pattern card started: one of each kind, in kind order (plurals, then the Muster kinds).
    expect(fresh.map((c) => c.dir)).toEqual(['formen', 'muster', 'muster', 'muster', 'formen']);
    // A plural started ten days ago: the kinds never started lead, then the plural
    const formenStarted = { ...states, [words.find((c) => c.dir === 'formen')!.id]: dueOld() };
    const next = planReview([...words, ...muster], gate, ctx(formenStarted), {
      now,
      family: 'pattern',
      maxDue: 0,
    });
    expect(next.queue.filter((c) => !formenStarted[c.id]).map((c) => c.dir)).toEqual([
      'muster',
      'muster',
      'muster',
      'formen',
      'muster',
    ]);
  });

  test('Muster kinds rotate, the kind with the fewest cards started leading', () => {
    expect(orderPatternFresh(muster, muster, {}, [], now).map((c) => c.muster!.kind)).toEqual([
      'rektion',
      'kollokation',
      'redemittel',
      'rektion',
      'kollokation',
      'redemittel',
      'rektion',
      'kollokation',
      'redemittel',
    ]);
    const started = {
      [muster[0].id]: dueOld(),
      [muster[1].id]: dueOld(),
      [muster[3].id]: dueOld(),
    };
    expect(
      orderPatternFresh(
        muster.filter((c) => !started[c.id]),
        muster,
        started,
        [],
        now,
      )
        .slice(0, 3)
        .map((c) => c.muster!.kind),
    ).toEqual(['redemittel', 'kollokation', 'rektion']);
    // through planReview: two Rektion cards started leaves Kollokation and Redemittel ahead
    const states = { [muster[0].id]: dueOld(), [muster[1].id]: dueOld() };
    const plan = planReview(muster, gate, ctx(states), { now, family: 'pattern', maxDue: 0 });
    expect(plan.queue.slice(0, 2).map((c) => c.muster!.kind)).toEqual([
      'kollokation',
      'redemittel',
    ]);
  });

  test('within a kind: lower level first, then file order', () => {
    const mixed = buildMusterDeck(deck('muster-rek', 'rektion', ['B1', 'A2', 'A1', 'A2']));
    expect(orderPatternFresh(mixed, mixed, {}, [], now).map((c) => c.de)).toEqual([
      'rektion-2',
      'rektion-1',
      'rektion-3',
      'rektion-0',
    ]);
  });

  test('the level gate: an entry above the reached level is never dealt fresh', () => {
    const mixed = buildMusterDeck(deck('muster-rek', 'rektion', ['A1', 'A2', 'B1']));
    const fresh = (learned: string[]) =>
      planReview(mixed, gate, ctx({}, learned), { now, family: 'pattern' }).queue.map(
        (c) => c.muster!.level,
      );
    // A1 is always open; A2 opens when an A2 topic is behind the learner, B1 likewise
    expect(fresh([])).toEqual(['A1']);
    expect(fresh(['a2-basis'])).toEqual(['A1', 'A2']);
    expect(fresh(['a2-basis', 'b1-basis'])).toEqual(['A1', 'A2', 'B1']);
    // a graded card above the reached level stays due
    const due = planReview(mixed, gate, ctx({ [mixed[2].id]: dueOld() }), {
      now,
      family: 'pattern',
    });
    expect(due.queue.map((c) => c.muster!.level)).toEqual(['B1', 'A1']);
  });
});
