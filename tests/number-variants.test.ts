/**
 * *Um 9 Uhr* and *um neun Uhr* are the same German sentence, so a translate answer takes a whole
 * cardinal in figures or in words. Everything that only looks like one stays graded: an article,
 * an ordinal, a date, a clock time with minutes, and a number typed into a gap.
 */
import { describe, expect, test } from 'bun:test';
import { answerMatches } from '@da/grading/cloze';
import { gradeTranslation, isOneEdit, spelledLikeItem } from '@da/grading/production';

const kind = (given: string, answer: string) => gradeTranslation(given, { answer }).kind;

describe('a cardinal in figures or in words', () => {
  test.each([
    ['Ich stehe um 9 Uhr auf.', 'Ich stehe um neun Uhr auf.'],
    ['Mit 16 hat er angefangen.', 'Mit sechzehn hat er angefangen.'],
    ['Ich hole dich um halb 8 ab.', 'Ich hole dich um halb acht ab.'],
    ['Sie ist 21 Jahre alt.', 'Sie ist einundzwanzig Jahre alt.'],
    ['Es kostet 37 Euro.', 'Es kostet siebenunddreißig Euro.'],
    ['Hier wohnen 100 Leute.', 'Hier wohnen hundert Leute.'],
    ['9 Leute kommen.', 'Neun Leute kommen.'],
    ['Es ist 1 Uhr.', 'Es ist ein Uhr.'],
    ['Er kommt um 6 und sie um 10 Uhr.', 'Er kommt um sechs und sie um zehn Uhr.'],
  ])('%s = %s, both ways', (figures, words) => {
    expect(kind(figures, words)).toBe('correct');
    expect(kind(words, figures)).toBe('correct');
  });

  test('a sentence may end in the typed figure', () => {
    expect(
      kind(
        'Um 5 bin ich da. Er kommt um 6. Dann essen wir.',
        'Um fünf bin ich da. Er kommt um sechs. Dann essen wir.',
      ),
    ).toBe('correct');
  });

  test('another number fails', () => {
    expect(kind('Ich stehe um 8 Uhr auf.', 'Ich stehe um neun Uhr auf.')).toBe('wrong');
    expect(kind('Von 6 bis 8.', 'Von acht bis sechs.')).toBe('wrong');
  });

  test('a wrong figure is never a typo, and no tag is charged for it', () => {
    const wrong = { kind: 'wrong' as const };
    const appointment = {
      answer: 'Der Termin ist am Freitag um 9 Uhr.',
      accept: ['Am Freitag um neun Uhr ist der Termin.'],
      focus: 'um-am-zeit',
      keyTokens: ['am', 'um'],
    };
    expect(gradeTranslation('Der Termin ist am Freitag um 8 Uhr.', appointment)).toEqual(wrong);
    expect(gradeTranslation('Der Termin ist am Freitag um 19 Uhr.', appointment)).toEqual(wrong);
    // Nothing pinned would otherwise charge every miss to the tag.
    expect(
      gradeTranslation('Der Termin ist am Freitag um 8 Uhr.', {
        ...appointment,
        keyTokens: undefined,
      }),
    ).toEqual(wrong);
    // The preposition is still the tag's, and a slip in a word is still a slip.
    expect(gradeTranslation('Der Termin ist am Freitag im 9 Uhr.', appointment)).toEqual({
      kind: 'wrong',
      focus: 'um-am-zeit',
    });
    expect(gradeTranslation('Der Termn ist am Freitag um neun Uhr.', appointment).kind).toBe(
      'spelling',
    );
  });

  test('a wrong figure the item pins is charged, because the item says so', () => {
    const spec = {
      answer: 'Mit 18 hat sie den Führerschein gemacht.',
      focus: 'zeitgrenzen-mit-zwischen',
      keyTokens: ['Mit', '18'],
    };
    expect(gradeTranslation('Mit 17 hat sie den Führerschein gemacht.', spec)).toEqual({
      kind: 'wrong',
      focus: 'zeitgrenzen-mit-zwischen',
    });
  });

  test('no number word is one edit from another, so a wrong one is never forgiven', () => {
    const units = 'ein zwei drei vier fünf sechs sieben acht neun'.split(' ');
    const teens = 'zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn';
    const tens = 'zwanzig dreißig vierzig fünfzig sechzig siebzig achtzig neunzig'.split(' ');
    const words = [
      'null',
      ...units,
      ...teens.split(' '),
      ...tens.flatMap((ten) => [ten, ...units.map((unit) => `${unit}und${ten}`)]),
      'hundert',
    ];
    expect(words.length).toBe(101);
    const close = words.flatMap((a, i) => words.slice(i + 1).filter((b) => isOneEdit(a, b)));
    expect(close).toEqual([]);
  });

  test('an article is not the figure 1', () => {
    expect(kind('Ich habe 1 Bruder.', 'Ich habe einen Bruder.')).toBe('wrong');
    expect(kind('Das ist 1 Haus.', 'Das ist ein Haus.')).toBe('wrong');
    expect(kind('Ich habe ein Uhr.', 'Ich habe eine Uhr.')).toBe('wrong');
    expect(kind('Ich habe 1 Uhr.', 'Ich habe eine Uhr.')).toBe('wrong');
  });

  test('an ordinal, a date and a time with minutes are other wordings', () => {
    expect(kind('Er kommt am drei Mai.', 'Er kommt am 3. Mai.')).toBe('wrong');
    expect(kind('Er kommt am 3. Mai.', 'Er kommt am dritten Mai.')).toBe('wrong');
    expect(kind('Heute ist der drei.', 'Heute ist der 3.')).toBe('wrong');
    expect(kind('Um neun:30 Uhr.', 'Um 9:30 Uhr.')).toBe('wrong');
    expect(kind('Um 9:30 Uhr.', 'Um halb zehn.')).toBe('wrong');
  });

  test('an ordinal beside a cardinal of the same number leaves a right answer right', () => {
    const answer = 'Er kommt am 9. Mai um neun Uhr.';
    expect(kind(answer, answer)).toBe('correct');
    expect(kind('Er kommt am neun Mai um neun Uhr.', answer)).toBe('wrong');
  });

  test('a pinned number is the same token either way, and still graded', () => {
    const spec = {
      answer: 'Die Lieferung kommt zwischen neun und elf Uhr.',
      focus: 'zeitgrenzen-mit-zwischen',
      keyTokens: ['zwischen', 'neun', 'und', 'elf'],
    };
    expect(gradeTranslation('Die Liferung kommt zwischen 9 und 11 Uhr.', spec).kind).toBe(
      'spelling',
    );
    expect(gradeTranslation('Die Lieferung kommt um 9 und 11 Uhr.', spec)).toEqual({
      kind: 'wrong',
      focus: 'zeitgrenzen-mit-zwischen',
    });
    expect(spelledLikeItem('Die Post kommt um 9.', spec)).toBe('Die Post kommt um neun.');
  });

  test('a gap takes the form its item lists', () => {
    expect(answerMatches('9', ['neun'])).toBe(false);
    expect(answerMatches('vier', ['4'])).toBe(false);
  });
});
