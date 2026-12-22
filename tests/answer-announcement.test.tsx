/**
 * A screen reader hears the verdict when an answer is checked.
 *
 * A live region is announced only when its text changes while the region is already in the page, so
 * each test takes the region from the unanswered item, sees it empty, answers, and reads the verdict
 * out of that same element. The explanation is never in it: it follows in reading order, and a
 * region that held it would say it twice. Fixtures state every field the assertions read.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { exerciseItemSchema } from '@da/schema';
import { ItemView } from '../src/components/exercises/ExerciseSet';

const explain = { en: 'The reason why.', ru: 'Вот почему.' };

afterEach(cleanup);

function show(item: unknown) {
  render(
    <ItemView
      instanceKey="only"
      setId="a1/t"
      item={exerciseItemSchema.parse(item)}
      lang="en"
      onResult={() => {}}
      locked={false}
      onNext={() => {}}
      nextLabel="Weiter →"
    />,
  );
}

const type = (value: string, field = 0) =>
  fireEvent.change(screen.getAllByRole('textbox')[field]!, { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const graded: { type: string; item: Record<string, unknown>; answerWrong: () => void }[] = [
  {
    type: 'mc',
    item: { prompt: 'Ich ___ müde.', options: ['bin', 'ist'], correct: 0 },
    answerWrong: () => press('ist'),
  },
  {
    type: 'cloze',
    item: { text: 'Ich {{bin}} müde.' },
    answerWrong: () => (type('ist'), press('Prüfen')),
  },
  {
    type: 'translate',
    item: { prompt_en: 'I am tired.', prompt_ru: 'Я устал.', answer: 'Ich bin müde.' },
    answerWrong: () => (type('Du bist da.'), press('Prüfen')),
  },
  {
    type: 'listen',
    item: { text: 'Ich bin müde.' },
    answerWrong: () => (type('Du bist da.'), press('Prüfen')),
  },
  {
    type: 'order',
    item: { words: ['ich', 'bin', 'müde'] },
    answerWrong: () => ['müde', 'bin', 'ich', 'Prüfen'].forEach(press),
  },
  {
    type: 'table',
    item: {
      columns: ['Präsens'],
      rows: [{ label: 'ich', cells: [{ answer: 'bin' }] }],
    },
    answerWrong: () => (type('ist'), press('Prüfen')),
  },
  {
    type: 'form',
    item: {
      source: ['Anna Berger, 24 Jahre'],
      fields: [
        { id: 'name', label: 'Name', answer: 'Anna Berger', given: true },
        { id: 'alter', label: 'Alter', answer: '24' },
      ],
    },
    answerWrong: () => (type('42'), press('Prüfen')),
  },
  {
    type: 'audio-comprehension',
    item: {
      question: 'Wer spricht?',
      options: ['Lena', 'Jonas'],
      correct: 0,
      source: { kind: 'tts', turns: [{ speaker: 'Lena', text: 'Hallo.' }] },
    },
    answerWrong: () => press('Jonas'),
  },
];

/** The one empty live region of an unanswered item. */
function emptyRegion(): HTMLElement {
  const regions = screen.getAllByRole('status').filter((el) => el.textContent === '');
  expect(regions).toHaveLength(1);
  return regions[0]!;
}

describe('the verdict is announced', () => {
  for (const { type: kind, item, answerWrong } of graded) {
    test(kind, () => {
      show({ id: 'i', type: kind, explain, ...item });
      const region = emptyRegion();
      answerWrong();
      expect(region.isConnected).toBe(true);
      expect(region.textContent).toContain('Leider falsch');
      expect(document.body.textContent).toContain('The reason why.');
      for (const live of screen.getAllByRole('status'))
        expect(live.textContent).not.toContain('The reason why.');
    });
  }

  test('match: each pair found and each error, then the verdict', () => {
    show({
      id: 'i',
      type: 'match',
      explain,
      pairs: [
        { left: 'eins', right: 'one' },
        { left: 'zwei', right: 'two' },
        { left: 'drei', right: 'three' },
      ],
    });
    const [progress, verdict] = screen.getAllByRole('status');
    press('eins');
    expect(screen.getByRole('button', { name: 'eins' }).getAttribute('aria-pressed')).toBe('true');
    press('two');
    expect(progress!.textContent).toContain('Errors: 1');
    press('one');
    expect(progress!.textContent).toContain('Pairs found: 1 / 3');
    ['zwei', 'two', 'drei', 'three'].forEach(press);
    expect(progress!.textContent).toBe('');
    expect(verdict!.textContent).toContain('Leider falsch');
  });
});

describe('a task without a verdict announces its model answer', () => {
  const open = {
    prompt: { en: 'Say who you are.', ru: 'Представьтесь.' },
    goal: { en: 'Name and city.', ru: 'Имя и город.' },
    model_answer: 'Ich heiße Anna.',
  };

  test('write', () => {
    localStorage.clear();
    show({ id: 'w', type: 'write', requirements: [open.goal], min_words: 1, ...open });
    const [model, saved] = screen.getAllByRole('status');
    expect(model!.textContent).toBe('');
    type('Hallo');
    press('Compare with model');
    expect(model!.textContent).toContain('Model');
    press('Save');
    expect(saved!.textContent).toContain('saved');
    localStorage.clear();
  });

  test('speak', () => {
    show({ id: 's', type: 'speak', mode: 'spoken-production', checklist: [open.goal], ...open });
    const region = emptyRegion();
    fireEvent.click(screen.getByRole('button', { name: /model/i }));
    expect(region.textContent).toContain('Model');
  });
});
