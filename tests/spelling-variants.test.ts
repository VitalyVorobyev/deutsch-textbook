/**
 * German spells some words two ways and ranks the two equally (Rat für deutsche
 * Rechtschreibung, § 39 E3 and the word list). A learner who types the one an item does not list
 * has made no mistake, so the grader reads each listed pair as one spelling — and nothing else.
 */
import { describe, expect, test } from 'bun:test';
import { answerMatches, dictationMatches } from '@da/grading/cloze';
import { evaluateFocusEvidence } from '@da/grading/evidence';
import { gradeTranslation, spelledLikeItem } from '@da/grading/production';
import { respellLike } from '@da/grading/variants';

const kind = (given: string, answer: string, accept: string[] = []) =>
  gradeTranslation(given, { answer, accept }).kind;

describe('equal spellings in a translate answer', () => {
  test.each([
    ['Ich bin zu Hause.', 'Ich bin zuhause.'],
    ['Ich gehe nach Hause.', 'Ich gehe nachhause.'],
    ['Kannst du das noch mal sagen?', 'Kannst du das nochmal sagen?'],
    ['Es regnet, so dass wir bleiben.', 'Es regnet, sodass wir bleiben.'],
    ['Er ist zu Gunsten der Kinder dafür.', 'Er ist zugunsten der Kinder dafür.'],
    ['Er ist dazu im Stande.', 'Er ist dazu imstande.'],
    ['Die Firma geht zu Grunde.', 'Die Firma geht zugrunde.'],
  ])('%s = %s, both ways', (split, joined) => {
    expect(kind(joined, split)).toBe('correct');
    expect(kind(split, joined)).toBe('correct');
  });

  test.each([
    ['Er fehlt auf Grund der Schmerzen.', 'Er fehlt aufgrund der Schmerzen.'],
    ['Er öffnet es mit Hilfe des Codes.', 'Er öffnet es mithilfe des Codes.'],
    ['Er kommt an Stelle des Chefs.', 'Er kommt anstelle des Chefs.'],
    ['Das kommt nicht in Frage.', 'Das kommt nicht infrage.'],
    ['Auf Seiten der Mieter ist es ruhig.', 'Aufseiten der Mieter ist es ruhig.'],
  ])('%s is taken for %s, and not the reverse', (split, joined) => {
    expect(kind(split, joined)).toBe('correct');
    // *Auf Grund laufen*, *in Frage 3*, *auf Seiten 3 und 4*: the split form also has a literal
    // reading, which the joined one cannot spell.
    expect(kind(joined, split)).toBe('wrong');
  });

  test('a sentence head keeps its capital, and the noun das Zuhause is another word', () => {
    expect(kind('Zuhause ist es warm.', 'Zu Hause ist es warm.')).toBe('correct');
    expect(kind('zuhause ist es warm.', 'Zu Hause ist es warm.')).toBe('spelling');
    expect(kind('Ich bin Zuhause.', 'Ich bin zu Hause.')).toBe('wrong');
    expect(kind('Das ist mein Zu Hause.', 'Das ist mein Zuhause.')).toBe('wrong');
  });

  test('a split or joined form the rules do not list still fails', () => {
    expect(kind('Wir sind zu sammen.', 'Wir sind zusammen.')).toBe('wrong');
    expect(kind('Ich gehe zufuß.', 'Ich gehe zu Fuß.')).toBe('wrong');
    expect(kind('Sprich so, dass alle es hören.', 'Sprich sodass alle es hören.')).toBe('wrong');
    expect(kind('Ich bin nachhause.', 'Ich bin zu Hause.')).toBe('wrong');
  });

  test('a typo elsewhere is still one slip, and a pinned word is still graded', () => {
    const spec = {
      answer: 'Es schneit, sodass die Schule heute geschlossen bleibt.',
      focus: 'sodass-folge',
      keyTokens: ['sodass', 'bleibt'],
    };
    expect(
      gradeTranslation('Es schneit, so dass die Schule heute geschlosen bleibt.', spec),
    ).toEqual({ kind: 'spelling', correction: { given: 'geschlosen', expected: 'geschlossen' } });
    // The connector is right; the article is not what the tag grades.
    expect(
      gradeTranslation('Es schneit, so dass der Schule heute geschlossen bleibt.', spec),
    ).toEqual({ kind: 'wrong' });
    expect(
      gradeTranslation('Es schneit, so dass die Schule bleibt heute geschlossen.', spec),
    ).toEqual({ kind: 'wrong', focus: 'sodass-folge' });
  });

  test('listing both spellings costs the tag nothing: the pinned one is still the model', () => {
    const spec = {
      answer: 'Der Laden schließt um sechs, sodass wir uns beeilen müssen.',
      accept: ['Der Laden schließt um sechs, so dass wir uns beeilen müssen.'],
      focus: 'sodass-folge',
      keyTokens: ['sodass', 'müssen'],
    };
    const wrong = { kind: 'wrong' as const, focus: 'sodass-folge' };
    for (const word of ['sodass', 'so dass'])
      expect(
        gradeTranslation(`Der Laden schließt um sechs, wir ${word} uns beeilen müssen.`, spec),
      ).toEqual(wrong);
  });

  test('focus_evidence reads the sentence in the spelling its item uses', () => {
    const spec = { answer: 'Es regnet, sodass wir drinnen bleiben.' };
    const predicates = { retained: ['sodass.*bleiben$'], failed: ['^(?!.*sodass)'] };
    const typed = 'Es regnet, so dass wir drin bleiben.';
    expect(evaluateFocusEvidence(typed, false, predicates)).toBe('failed');
    expect(evaluateFocusEvidence(spelledLikeItem(typed, spec), false, predicates)).toBe('retained');
  });
});

describe('equal spellings in a typed gap or cell', () => {
  test('a listed pair matches, at a sentence head too', () => {
    expect(answerMatches('so dass', ['sodass'])).toBe(true);
    expect(answerMatches('nachhause', ['nach Hause'])).toBe(true);
    expect(answerMatches('zuhause', ['Zu Hause'], { sentenceHead: true })).toBe(true);
  });

  test('case, the noun and an unlisted split stay graded', () => {
    expect(answerMatches('Zu Hause', ['Zuhause'])).toBe(false);
    expect(answerMatches('Zuhause', ['zu Hause'])).toBe(false);
    expect(answerMatches('zu sammen', ['zusammen'])).toBe(false);
  });
});

test('dictation takes only the spellings its item lists', () => {
  expect(dictationMatches('Ich bin zuhause', ['Ich bin zu Hause.'])).toBe(false);
  expect(dictationMatches('Ich bin zuhause', ['Ich bin zu Hause.', 'Ich bin zuhause.'])).toBe(true);
});

test('a text without a listed form comes back unchanged', () => {
  const text = 'Wir  gehen — „morgen“ — zusammen.';
  expect(respellLike(text, 'Ich bin zu Hause.')).toBe(text);
});
