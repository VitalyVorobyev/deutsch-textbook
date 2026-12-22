/**
 * The Muster card: the frame with an inline gap and the sentence's meaning, nothing of the
 * answer before checking; after checking, the whole sentence with the authored filling, the
 * verdict, the learner's input when wrong, "Auch richtig", the citation form with its gloss and
 * the note. One grade goes back to the caller. The fixture states every field the assertions read.
 */
import { afterEach, describe, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import MusterCard from '../src/components/srs/MusterCard';
import { Rating, type CardDef } from '../src/lib/srs';

const wartenAuf: CardDef = {
  id: 'muster-rek::warten-auf::muster',
  deckId: 'muster-rek',
  dir: 'muster',
  de: 'warten-auf',
  en: 'to wait for',
  ru: 'ждать',
  exampleDe: '',
  exampleEn: '',
  exampleRu: '',
  pos: 'rektion',
  note: { en: 'auf takes the accusative here.', ru: 'auf здесь с винительным.' },
  muster: {
    kind: 'rektion',
    level: 'A2',
    order: 0,
    citation: 'warten auf + Akk',
    frames: [
      {
        de: 'Ich warte ___ Bus.',
        answer: 'auf den',
        en: 'I am waiting for the bus.',
        ru: 'Я жду автобус.',
      },
      {
        de: 'Wir warten ___ Zug.',
        answer: 'auf den',
        en: 'We are waiting for the train.',
        ru: 'Мы ждём поезд.',
      },
    ],
  },
};

afterEach(cleanup);

function answer(value: string) {
  fireEvent.change(screen.getByRole('textbox'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: /prüfen|check|проверить|перевірити/i }));
}

describe('MusterCard', () => {
  test('the question side shows the frame chosen, its meaning and the kind — never the answer side', () => {
    const { container } = render(<MusterCard card={wartenAuf} frameIndex={1} onGrade={() => {}} />);
    expect(container.textContent).toContain('Wir warten');
    expect(container.textContent).toContain('We are waiting for the train.');
    expect(container.textContent).toContain('Rektion');
    expect(container.textContent).not.toContain('warten auf + Akk');
    expect(container.textContent).not.toContain('to wait for');
    expect(container.textContent).not.toContain('auf den');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
  });

  test('the verdict and the whole sentence arrive in a live region that was already there', () => {
    render(<MusterCard card={wartenAuf} frameIndex={0} onGrade={() => {}} />);
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    answer('auf dem');
    expect(region.isConnected).toBe(true);
    expect(region.textContent).toBe('✗ Falsch Ich warte auf den Bus.');
  });

  test('wrong: the sentence with the authored filling, the input, the citation and Again suggested', () => {
    const onGrade = mock(() => {});
    const { container } = render(<MusterCard card={wartenAuf} frameIndex={0} onGrade={onGrade} />);
    answer('auf dem');
    expect(container.querySelector('[data-filling="wrong"]')?.textContent).toBe('auf den');
    expect(container.textContent).toContain('auf dem');
    expect(container.querySelector('[data-citation]')?.textContent).toBe('warten auf + Akk');
    expect(container.textContent).toContain('auf takes the accusative here.');
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onGrade).toHaveBeenCalledWith(Rating.Again, { kind: 'wrong' });
  });

  test('a determiner twin is right, shown as "Auch richtig" beside the authored filling', () => {
    const onGrade = mock(() => {});
    const { container } = render(<MusterCard card={wartenAuf} frameIndex={0} onGrade={onGrade} />);
    answer('auf einen');
    expect(container.querySelector('[data-filling="correct"]')?.textContent).toBe('auf den');
    expect(container.textContent).toMatch(/Auch richtig:\s*auf einen/);
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onGrade).toHaveBeenCalledWith(Rating.Good, { kind: 'correct' });
  });
});
