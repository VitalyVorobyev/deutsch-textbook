/**
 * The typed Formen card: three labelled fields for a verb, a per-part verdict after checking,
 * and one grade handed back to the caller with the card's summary verdict — the caller owns
 * the FSRS write and the retry rule. The fixture states every field the assertions read.
 */
import { afterEach, describe, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import FormenCard from '../src/components/srs/FormenCard';
import { Rating, type CardDef } from '../src/lib/srs';

const fahren: CardDef = {
  id: 'd::fahren::formen',
  deckId: 'd',
  dir: 'formen',
  de: 'fahren',
  en: 'to drive',
  ru: 'ехать',
  exampleDe: 'Wir fahren nach Berlin.',
  exampleEn: 'We are driving to Berlin.',
  exampleRu: 'Мы едем в Берлин.',
  pos: 'verb',
  forms: [
    { key: 'praesens', answer: 'fährt' },
    { key: 'praeteritum', answer: 'fuhr' },
    { key: 'perfekt', answer: 'ist gefahren' },
  ],
};

afterEach(cleanup);

function answer(values: string[]) {
  const fields = screen.getAllByRole('textbox');
  expect(fields).toHaveLength(values.length);
  values.forEach((value, i) => fireEvent.change(fields[i], { target: { value } }));
  fireEvent.click(screen.getByRole('button', { name: /prüfen|check|проверить|перевірити/i }));
}

describe('FormenCard', () => {
  test('a verb shows three labelled fields and never the answers before checking', () => {
    const { container } = render(<FormenCard card={fahren} onGrade={() => {}} />);
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    expect(screen.getByLabelText('Perfekt · er/sie hat/ist …')).toBeTruthy();
    expect(container.textContent).not.toContain('fuhr');
    expect(container.textContent).not.toContain('gefahren');
  });

  test('the verdict and the forms arrive in a live region that was already there', () => {
    render(<FormenCard card={fahren} onGrade={() => {}} />);
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    answer(['fährt', 'fahrte', 'ist gefahren']);
    expect(region.isConnected).toBe(true);
    expect(region.textContent).toBe('✗ Falsch fährt · fuhr · ist gefahren');
  });

  test('one wrong part is marked alone, and Again goes back with the summary verdict', () => {
    const onGrade = mock(() => {});
    const { container } = render(<FormenCard card={fahren} onGrade={onGrade} />);
    answer(['fährt', 'fahrte', 'ist gefahren']);
    const marks = [...container.querySelectorAll('[data-part]')].map((el) => [
      el.getAttribute('data-part'),
      el.getAttribute('data-correct'),
    ]);
    expect(marks).toEqual([
      ['praesens', 'true'],
      ['praeteritum', 'false'],
      ['perfekt', 'true'],
    ]);
    // the correct form is shown once answered
    expect(container.textContent).toContain('fuhr');
    fireEvent.keyDown(window, { key: '1' });
    expect(onGrade).toHaveBeenCalledWith(Rating.Again, { kind: 'wrong' });
  });

  test('an umlaut substitute fails its part as a near miss', () => {
    const onGrade = mock(() => {});
    render(<FormenCard card={fahren} onGrade={onGrade} />);
    answer(['faehrt', 'fuhr', 'ist gefahren']);
    expect(screen.getByText('Umlaute!')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onGrade).toHaveBeenCalledWith(Rating.Again, { kind: 'umlaut' });
  });

  test('all parts right suggests Good', () => {
    const onGrade = mock(() => {});
    render(<FormenCard card={fahren} onGrade={onGrade} />);
    answer(['fährt', 'fuhr', 'ist gefahren']);
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onGrade).toHaveBeenCalledWith(Rating.Good, { kind: 'correct' });
  });

  test('an alternate passes, and the answer side names it as also correct', () => {
    const onGrade = mock(() => {});
    const pizza: CardDef = {
      ...fahren,
      id: 'd::Pizza::formen',
      de: 'Pizza',
      gender: 'f',
      pos: 'noun',
      forms: [{ key: 'plural', answer: 'die Pizzas', accept: ['die Pizzen'] }],
    };
    const { container } = render(<FormenCard card={pizza} onGrade={onGrade} />);
    answer(['die Pizzen']);
    expect(container.querySelector('[data-part="plural"]')?.getAttribute('data-correct')).toBe(
      'true',
    );
    expect(container.textContent).toContain('die Pizzas');
    expect(container.textContent).toContain('Auch richtig: die Pizzen');
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onGrade).toHaveBeenCalledWith(Rating.Good, { kind: 'correct' });
  });
});
