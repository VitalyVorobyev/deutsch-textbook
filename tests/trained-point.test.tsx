/**
 * The line "What you are practising here is right" on a wrong `translate`.
 *
 * It must be true whenever it is shown: a learner who reads it over a broken form has been told to
 * keep the mistake. Most of these cases are therefore the ones where it stays silent although the
 * grader charged nothing to the tag.
 */
import { afterEach, describe, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { focusIntroducedBy } from '@da/content/focus-tags';
import { gradeTranslation, trainedPointHeld } from '@da/grading/production';
import { translateItemSchema } from '@da/schema';
import { Translate } from '../src/components/exercises/Translate';
import { showsTrainedPointHeld, VERB_POINT_FOCUS } from '../src/lib/trained-point';
import { WORD_ORDER_FOCUS } from '../src/lib/training';

afterEach(cleanup);

const item = (fields: {
  focus?: string;
  answer: string;
  accept?: string[];
  key_tokens?: string[];
  focus_evidence?: { retained: string[]; failed: string[] };
}) =>
  translateItemSchema.parse({
    id: 'fixture',
    type: 'translate',
    prompt_en: 'Fixture.',
    prompt_ru: 'Пример.',
    ...fields,
  });

/** Shown? — after checking that the answer is a miss the grader charged to no tag. */
function shown(given: string, it: ReturnType<typeof item>): boolean {
  const verdict = gradeTranslation(given, {
    answer: it.answer,
    accept: it.accept,
    focus: it.focus,
    keyTokens: it.key_tokens,
  });
  expect(verdict).toEqual({ kind: 'wrong' });
  return showsTrainedPointHeld(given, it);
}

const order = item({
  focus: 'nebensatz-verbende',
  answer: 'Ich bleibe zu Hause, weil ich heute den Brief schreiben muss.',
  key_tokens: ['muss'],
});
const verb = item({
  focus: 'hoeflich-konjunktiv',
  answer: 'Ich würde mich freuen, wenn Sie den Termin am Montag verschieben.',
  key_tokens: ['würde'],
});
const form = item({
  focus: 'akkusativ-artikel',
  answer: 'Ich kaufe den Apfel für meine Mutter im Laden.',
  key_tokens: ['den'],
});

describe('shown: the wrong word cannot touch the trained point', () => {
  test('word order: a wrong article or another noun leaves every place as it was', () => {
    expect(shown('Ich bleibe zu Hause, weil ich heute dem Brief schreiben muss.', order)).toBe(
      true,
    );
    expect(shown('Ich bleibe zu Hause, weil ich heute den Bericht schreiben muss.', order)).toBe(
      true,
    );
  });

  test('verb form: a wrong article elsewhere', () => {
    expect(shown('Ich würde mich freuen, wenn Sie dem Termin am Montag verschieben.', verb)).toBe(
      true,
    );
  });

  test('any other tag: misspellings, or another noun far from the pinned word', () => {
    expect(shown('Ich kaufe den Apfel für meine Muttter im Ladden.', form)).toBe(true);
    expect(shown('Ich kaufe den Apfel für meine Mutter im Supermarkt.', form)).toBe(true);
  });

  test('a lower-case first letter does not hide it', () => {
    expect(shown('ich kaufe den Apfel für meine Mutter im Supermarkt.', form)).toBe(true);
  });
});

describe('silent: no pinned word diverged, and the point may still be wrong', () => {
  test('unfinished, longer and moved answers', () => {
    expect(shown('Ich bleibe zu Hause, weil ich muss.', order)).toBe(false);
    expect(shown('Ich bleibe zu Hause, weil ich heute den Brief zu schreiben muss.', order)).toBe(
      false,
    );
    expect(shown('Ich bleibe zu Hause, weil heute ich den Brief schreiben muss.', order)).toBe(
      false,
    );
  });

  test('words added at the end, and two nouns that changed places', () => {
    expect(shown(`${form.answer} Heute nicht.`, form)).toBe(false);
    const names = item({
      focus: 'nebensatz-verbende',
      answer: 'Ich weiß, dass Anna Peter heute im Krankenhaus besuchen muss.',
      key_tokens: ['muss'],
    });
    expect(shown('Ich weiß, dass Peter Anna heute im Krankenhaus besuchen muss.', names)).toBe(
      false,
    );
  });

  test('another conjunction, which asks for another word order', () => {
    expect(shown('Ich bleibe zu Hause, denn ich heute den Brief schreiben muss.', order)).toBe(
      false,
    );
  });

  test('the unpinned half of a verb form, and another subject', () => {
    expect(shown('Ich würde mich gefreut, wenn Sie den Termin am Montag verschieben.', verb)).toBe(
      false,
    );
    expect(shown('Ich würde mich freuen, wenn er den Termin am Montag verschieben.', verb)).toBe(
      false,
    );
  });

  test('a case tag with a wrong article elsewhere: the same rule, broken twice over', () => {
    expect(shown('Ich kaufe den Apfel für meiner Mutter im Laden.', form)).toBe(false);
  });

  test('another noun beside the pinned article may need another article', () => {
    expect(shown('Ich kaufe den Birne für meine Mutter im Laden.', form)).toBe(false);
  });

  test('another form of the same noun, or an umlaut that changes the form', () => {
    expect(shown('Ich kaufe den Apfel für meine Mütter im Supermarkt.', form)).toBe(false);
    expect(shown('Ich kaufe den Apfel für meine Muttern im Supermarkt.', form)).toBe(false);
    const past = item({
      focus: 'praeposition-genitiv',
      answer: 'Wegen der Kälte mussten wir heute lange im Hotel bleiben.',
      key_tokens: ['Wegen', 'der'],
    });
    expect(shown('Wegen der Kälte müssten wir heute lange im Zimmer bleiben.', past)).toBe(false);
  });

  test('an answer that is mostly something else', () => {
    const short = item({
      focus: 'verbzweit',
      answer: 'Heute kocht Anna Suppe.',
      key_tokens: ['kocht'],
    });
    expect(shown('Heute kocht Peter Fisch.', short)).toBe(false);
  });

  test('four wrong words, however long the sentence', () => {
    const long = item({
      focus: 'nebensatz-verbende',
      answer: 'Anna sagt, dass der Lehrer am Montag mit dem Bus in die Schule kommt.',
      key_tokens: ['kommt'],
    });
    const three = 'Anna sagt, dass der Bruder am Dienstag mit dem Zug in die Schule kommt.';
    expect(shown(three, long)).toBe(true);
    expect(shown(three.replace('Schule', 'Stadt'), long)).toBe(false);
  });

  test('no focus, no pins, or a rendering without a pinned word', () => {
    const typed = 'Ich kaufe den Apfel für meine Mutter im Supermarkt.';
    const spec = { answer: form.answer, keyTokens: ['den'] };
    expect(trainedPointHeld(typed, { ...spec, focus: 'akkusativ-artikel' }, 'form')).toBe(true);
    expect(trainedPointHeld(typed, spec, 'form')).toBe(false);
    expect(shown(typed, item({ answer: form.answer, key_tokens: ['den'] }))).toBe(false);
    const unpinned = item({ focus: 'akkusativ-artikel', answer: form.answer });
    expect(showsTrainedPointHeld(typed, unpinned)).toBe(false);
    const other = item({
      focus: 'verbzweit',
      answer: 'Heute gehe ich mit meiner Schwester ins Kino.',
      accept: ['Ich besuche heute mit meiner Schwester das Kino.'],
      key_tokens: ['gehe'],
    });
    expect(shown('Ich besuche heute mit meiner Schwester das Museum.', other)).toBe(false);
  });

  test('a charged miss and a correct answer', () => {
    expect(showsTrainedPointHeld('Ich kaufe dem Apfel für meine Mutter im Laden.', form)).toBe(
      false,
    );
    expect(showsTrainedPointHeld(form.answer, form)).toBe(false);
  });

  test('focus_evidence that does not say the point survived', () => {
    const typed = 'Ich bleibe zu Hause, weil ich heute dem Brief schreiben muss.';
    const withEvidence = (retained: string[], failed: string[]) =>
      item({
        focus: 'nebensatz-verbende',
        answer: order.answer,
        key_tokens: ['muss'],
        focus_evidence: { retained, failed },
      });
    expect(shown(typed, withEvidence(['schreiben muss$'], ['\\bmuss ich\\b']))).toBe(true);
    expect(shown(typed, withEvidence(['den Brief'], ['\\bmuss ich\\b']))).toBe(false);
    expect(shown(typed, withEvidence(['schreiben muss$'], ['dem Brief']))).toBe(false);
  });
});

test('every listed verb tag exists and is not a word-order tag', () => {
  for (const tag of VERB_POINT_FOCUS) {
    expect(focusIntroducedBy).toHaveProperty(tag);
    expect(WORD_ORDER_FOCUS.has(tag)).toBe(false);
  }
});

describe('on screen', () => {
  function submit(typed: string) {
    const onResult = mock(() => {});
    render(
      <Translate
        item={form}
        lang="en"
        onResult={onResult}
        locked={false}
        onNext={mock(() => {})}
        nextLabel="Weiter →"
      />,
    );
    fireEvent.change(screen.getByRole('textbox'), { target: { value: typed } });
    expect(line()).toBeNull(); // nothing is said about an answer that is still being typed
    fireEvent.click(screen.getByRole('button', { name: 'Prüfen' }));
    return (onResult.mock.calls[0] as unknown[])[0];
  }
  const line = () => screen.queryByText(/What you are practising here is right/);

  test('the line stands beside a verdict that stays wrong, and the attempt is logged as before', () => {
    const result = submit('Ich kaufe den Apfel für meine Mutter im Supermarkt.');
    expect(line()).not.toBeNull();
    expect(screen.getByRole('status').textContent).toMatch(/falsch|nicht/i);
    expect(result).toEqual({
      correct: false,
      given: 'Ich kaufe den Apfel für meine Mutter im Supermarkt.',
      focus: null,
      focusEvidence: undefined,
    });
  });

  test('no line on a miss of the trained form, nor on a correct answer', () => {
    submit('Ich kaufe dem Apfel für meine Mutter im Laden.');
    expect(line()).toBeNull();
    cleanup();
    submit(form.answer);
    expect(line()).toBeNull();
  });
});
