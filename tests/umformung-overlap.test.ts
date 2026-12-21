/**
 * The token-overlap check on an Umformung frame: a filling's content words must have a
 * counterpart in the source sentence.
 *
 * Every assertion states the two sentences it compares and, where a strong verb's stem changes,
 * the verb forms the lookup reads. Nothing here reads content/.
 */
import { describe, expect, test } from 'bun:test';
import { crudeStem, umformungNewWords, verbIndex } from '@da/content/umformung-overlap';

const noVerbs = verbIndex([]);
const verbs = verbIndex([
  ['kommen', 'kommt', 'kam', 'gekommen'],
  ['nehmen', 'nimmt', 'nahm', 'genommen'],
  ['essen', 'isst', 'aß', 'gegessen'],
]);

describe('umformungNewWords', () => {
  test('a reordered clause adds nothing', () => {
    expect(
      umformungNewWords('ich krank bin', 'Ich bleibe zu Hause. Ich bin krank.', noVerbs),
    ).toEqual([]);
  });

  test('function words may be added, dropped or swapped', () => {
    // sollen dropped, the Konjunktiv II of haben added, kein dropped
    expect(
      umformungNewWords('ich Zeit hätte', 'Ich habe keine Zeit. Deshalb komme ich nicht.', noVerbs),
    ).toEqual([]);
    // a relative pronoun for the personal pronoun
    expect(
      umformungNewWords('der ich geholfen habe', 'Das ist Anna. Ich habe ihr geholfen.', noVerbs),
    ).toEqual([]);
  });

  test('another inflected form of a word in the source is the same word', () => {
    expect(umformungNewWords('den Zug zu verpassen', 'Ich verpasse den Zug.', noVerbs)).toEqual([]);
    expect(umformungNewWords('mit dem Bus zu fahren', 'Sie fährt mit dem Bus.', noVerbs)).toEqual(
      [],
    );
    expect(umformungNewWords('er einen Kurs gemacht hat', 'Er macht einen Kurs.', noVerbs)).toEqual(
      [],
    );
  });

  test('a separable verb matches across its split and its inner zu', () => {
    expect(
      umformungNewWords('die Freunde abzuholen', 'Wir wollen die Freunde abholen.', noVerbs),
    ).toEqual([]);
    expect(umformungNewWords('ich früh aufstehe', 'Ich stehe früh auf.', noVerbs)).toEqual([]);
    expect(umformungNewWords('stehe ich früh auf', 'weil ich früh aufstehe', noVerbs)).toEqual([]);
    expect(
      umformungNewWords('das Fenster zuzumachen', 'Du musst das Fenster zumachen.', noVerbs),
    ).toEqual([]);
  });

  test('a strong verb crosses its stem change only through the vocabulary’s forms', () => {
    const from = 'Ich bin nach Hause gekommen.';
    expect(umformungNewWords('ich nach Hause kam', from, noVerbs)).toEqual(['kam']);
    expect(umformungNewWords('ich nach Hause kam', from, verbs)).toEqual([]);
    expect(umformungNewWords('das Fahrrad zu nehmen', 'Sie nimmt das Fahrrad.', verbs)).toEqual([]);
    expect(umformungNewWords('wir gegessen hatten', 'Zuerst aßen wir.', verbs)).toEqual([]);
  });

  test('a new noun, verb or adjective is named, once, in order', () => {
    expect(umformungNewWords('er kein Motorrad hat', 'Er hat kein Auto.', verbs)).toEqual([
      'motorrad',
    ]);
    expect(
      umformungNewWords('ich schnell zur Arbeit laufe', 'Ich gehe zur Arbeit.', verbs),
    ).toEqual(['schnell', 'laufe']);
    // two verbs with the same prefix are not one verb
    expect(umformungNewWords('ich es verstehe', 'Ich verpasse es.', verbs)).toEqual(['verstehe']);
    expect(umformungNewWords('ich unterrichte', 'Ich unterschreibe.', verbs)).toEqual([
      'unterrichte',
    ]);
  });
});

describe('crudeStem', () => {
  test('folds umlauts, drops a participle’s ge- and one ending', () => {
    expect(crudeStem('fährt')).toBe('fahr');
    expect(crudeStem('gekauft')).toBe('kauf');
    expect(crudeStem('gehen')).toBe('geh');
    expect(crudeStem('Kinder')).toBe('kinder');
  });
});
