/**
 * A cloze gap of three or more words, or one asking for a lexical verb, must be cued
 * (packages/content/src/cloze-cues.ts, enforced by `bun run validate`). Every fixture states the
 * text, instruction, translation and verbs the verdict depends on; none reads the corpus.
 */
import { describe, expect, test } from 'bun:test';
import { clozeCueProblems, phraseGaps, verbGaps, verbLexicon } from '@da/content/cloze-cues';

describe('phrase gaps must be cued', () => {
  test('an uncued three-word gap fails, naming the gap and the repair', () => {
    const problems = clozeCueProblems({ text: 'Die Reparatur hat {{über drei Tage}} gedauert.' });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('{{über drei Tage}}');
    expect(problems[0]).toContain('3-word');
    expect(problems[0]).toContain('name the base words in brackets after the sentence');
  });

  test('a bracket naming the base words after the sentence cues it', () => {
    const item = { text: 'Die Reparatur hat {{über drei Tage}} gedauert. (über + drei Tage)' };
    expect(clozeCueProblems(item)).toEqual([]);
    expect(phraseGaps(item)[0]!.cues).toEqual(['bracket']);
  });

  test('a bracket in base form cues the inflected phrase', () => {
    expect(
      clozeCueProblems({
        text: 'Der Onlinekurs ist {{meiner Meinung nach}} zu schnell. (nach + meine Meinung)',
      }),
    ).toEqual([]);
    expect(
      clozeCueProblems({ text: 'Wir gehen {{um den Park herum}}. (um … herum + der Park)' }),
    ).toEqual([]);
  });

  test('a bracket that names a different gap does not cue this one', () => {
    const problems = clozeCueProblems({
      text: 'Der Zug {{fährt}} {{zwischen dem ersten und dem dritten Mai}} nicht. (fahren)',
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('zwischen dem ersten und dem dritten Mai');
  });

  test('a two-word gap needs no cue', () => {
    expect(clozeCueProblems({ text: 'Ich warte {{auf dich}}.' })).toEqual([]);
    expect(phraseGaps({ text: 'Ich warte {{auf dich}}.' })).toEqual([]);
  });

  test('only the first alternative is counted', () => {
    expect(clozeCueProblems({ text: 'Das ist das Auto {{Lenas|von Lena selbst}}.' })).toEqual([]);
  });

  test('an instruction that names the content words cues it', () => {
    const item = {
      text: 'Ich habe {{wegen des Regens}} gewartet.',
      instruction: { en: 'Use: wegen des Regens.', ru: 'Используйте: wegen des Regens.' },
    };
    expect(clozeCueProblems(item)).toEqual([]);
    expect(phraseGaps(item)[0]!.cues).toEqual(['instruction']);
  });

  test('an instruction that names nothing in the gap does not cue it', () => {
    expect(
      clozeCueProblems({
        text: 'Mein Sohn geht heute {{nicht in die Schule}}.',
        instruction: { en: 'Complete the sentence.', ru: 'Дополните предложение.' },
      }),
    ).toHaveLength(1);
  });

  test('a translation of the sentence cues it', () => {
    const item = {
      text: 'Mein Sohn geht heute {{nicht in die Schule}}.',
      translation: {
        en: 'My son is not going to school today.',
        ru: 'Мой сын сегодня не идёт в школу.',
      },
    };
    expect(clozeCueProblems(item)).toEqual([]);
    expect(phraseGaps(item)[0]!.cues).toEqual(['translation']);
  });
});

describe('lexical-verb gaps must be cued', () => {
  // The lexicon states every verb an assertion below depends on; nothing is read from the decks.
  const lexicon = verbLexicon([
    { de: 'aufräumen', partizip2: 'aufgeräumt', praesens_3sg: 'räumt auf' },
    { de: 'einkaufen', partizip2: 'eingekauft', praesens_3sg: 'kauft ein' },
    { de: 'arbeiten', partizip2: 'gearbeitet', praesens_3sg: 'arbeitet' },
    { de: 'machen', partizip2: 'gemacht', praesens_3sg: 'macht' },
    { de: 'gehen', partizip2: 'gegangen', praesens_3sg: 'geht' },
    { de: 'stehlen', partizip2: 'gestohlen', praesens_3sg: 'stiehlt' },
    // its Präteritum stem kann- is spelled like the modal
    { de: 'kennen', partizip2: 'gekannt', praesens_3sg: 'kennt' },
    // auxiliaries and modals stay out even when a deck lists them
    { de: 'haben', partizip2: 'gehabt', praesens_3sg: 'hat' },
    { de: 'sein', partizip2: 'gewesen', praesens_3sg: 'ist' },
    { de: 'müssen', partizip2: 'gemusst', praesens_3sg: 'muss' },
  ]);
  const separable = 'Heute {{räume}} ich die Küche {{auf}}.';

  test('an uncued separable verb fails, naming its infinitive and the repair', () => {
    const problems = clozeCueProblems({ text: separable }, lexicon);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('{{räume}}');
    expect(problems[0]).toContain('lexical verb aufräumen');
    expect(problems[0]).toContain('name the infinitive in brackets after the sentence');
  });

  test('without a lexicon only phrase gaps are checked', () => {
    expect(clozeCueProblems({ text: separable })).toEqual([]);
  });

  test('a bracket naming the infinitive cues the split verb', () => {
    const item = { text: `${separable} (aufräumen)` };
    expect(clozeCueProblems(item, lexicon)).toEqual([]);
    expect(verbGaps(item, lexicon)[0]!.cues).toEqual(['bracket', 'text']);
  });

  test('an instruction naming the infinitive cues it', () => {
    const item = {
      text: separable,
      instruction: { en: 'Use aufräumen.', ru: 'Используйте aufräumen.' },
    };
    expect(clozeCueProblems(item, lexicon)).toEqual([]);
    expect(verbGaps(item, lexicon)[0]!.cues).toEqual(['instruction']);
  });

  test('an instruction that names no verb does not cue it', () => {
    const item = {
      text: separable,
      instruction: { en: 'Complete the sentence.', ru: 'Дополните предложение.' },
    };
    expect(clozeCueProblems(item, lexicon)).toHaveLength(1);
  });

  test('a translation cues it', () => {
    const item = {
      text: separable,
      translation: { en: 'Today I am tidying the kitchen.', ru: 'Сегодня я убираю кухню.' },
    };
    expect(clozeCueProblems(item, lexicon)).toEqual([]);
    expect(verbGaps(item, lexicon)[0]!.cues).toEqual(['translation']);
  });

  test('a gap whose answer is the infinitive is cued by a translation, not a bracket', () => {
    const text = 'Wir möchten am Samstag {{einkaufen}}.';
    expect(clozeCueProblems({ text }, lexicon)).toHaveLength(1);
    expect(
      clozeCueProblems(
        {
          text,
          translation: {
            en: "We'd like to do the shopping on Saturday.",
            ru: 'В субботу мы хотели бы сходить за покупками.',
          },
        },
        lexicon,
      ),
    ).toEqual([]);
  });

  test('auxiliary and modal gaps are framed by the sentence and need no cue', () => {
    for (const text of [
      'Ich {{habe}} heute lange gearbeitet.',
      'Morgen {{ist}} Montag.',
      'Ich {{muss}} heute arbeiten.',
      'Wir {{haben}} gestern {{gemusst}}.',
    ])
      expect(verbGaps({ text }, lexicon)).toEqual([]);
  });

  test('a Perfekt bracket still needs its participle named', () => {
    const text = 'Ich {{habe}} am Samstag lange {{gearbeitet}}.';
    const problems = clozeCueProblems({ text }, lexicon);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('{{gearbeitet}}');
    expect(clozeCueProblems({ text: `${text} (arbeiten)` }, lexicon)).toEqual([]);
  });

  test('a modal form is never read as a lexical verb that shares its spelling', () => {
    expect(verbGaps({ text: 'Ich {{kann}} gut schwimmen.' }, lexicon)).toEqual([]);
    expect(verbGaps({ text: 'Wir {{kannten}} niemanden.' }, lexicon)[0]!.lemmas).toEqual([
      'kennen',
    ]);
  });

  test('a separable stem is that verb only when its prefix follows', () => {
    // the lexicon has einkaufen and no kaufen
    expect(verbGaps({ text: 'Ich {{kaufe}} heute {{ein}}.' }, lexicon)[0]!.lemmas).toEqual([
      'einkaufen',
    ]);
    expect(verbGaps({ text: 'Ich {{kaufe}} heute Brot.' }, lexicon)).toEqual([]);
  });

  test('a noun sharing a verb stem is not a verb gap', () => {
    expect(verbGaps({ text: 'Ich habe heute viel {{Arbeit}}.' }, lexicon)).toEqual([]);
    expect(verbGaps({ text: 'Der {{Einkauf}} war teuer.' }, lexicon)).toEqual([]);
  });

  test('a strong Präteritum and a participle used as an adjective are verb gaps', () => {
    expect(verbGaps({ text: 'Gestern {{ging}} ich in den Park.' }, lexicon)[0]!.lemmas).toEqual([
      'gehen',
    ]);
    expect(verbGaps({ text: 'Das {{gestohlene}} Fahrrad ist weg.' }, lexicon)[0]!.lemmas).toEqual([
      'stehlen',
    ]);
  });

  test('the verb printed in the sentence names it, a noun of the same stem does not', () => {
    expect(clozeCueProblems({ text: 'machen → {{gemacht}}' }, lexicon)).toEqual([]);
    expect(
      clozeCueProblems({ text: 'Nach der Arbeit habe ich noch {{gearbeitet}}.' }, lexicon),
    ).toHaveLength(1);
  });
});
