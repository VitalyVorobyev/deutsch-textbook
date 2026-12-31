/**
 * The Muster card: the frame with an inline gap and the sentence's meaning, nothing of the
 * answer before checking; after checking, the whole sentence with the authored filling, the
 * verdict, the learner's input when wrong, "Auch richtig", the citation form with its gloss and
 * the note. One grade goes back to the caller. The fixture states every field the assertions read.
 */
import { afterEach, describe, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MusterKind } from '@da/schema';
import MusterCard from '../src/components/srs/MusterCard';
import { Rating, type CardDef, type MusterFrame } from '../src/lib/srs';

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

  test('wrong: the right filling has its own line, before the other right ones', () => {
    const frame = { ...wartenAuf.muster!.frames[0]!, accept: ['auf unseren'] };
    const card = { ...wartenAuf, muster: { ...wartenAuf.muster!, frames: [frame] } };
    const { container } = render(<MusterCard card={card} frameIndex={0} onGrade={() => {}} />);
    answer('auf dem');
    const line = container.querySelector('[data-right-filling]')!;
    expect(line.textContent).toBe('Richtig: auf den');
    const also = screen.getByText('auf unseren').parentElement!;
    expect(also.textContent).toBe('Auch richtig: auf unseren');
    expect(line.compareDocumentPosition(also) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    const right = render(<MusterCard card={card} frameIndex={0} onGrade={() => {}} />);
    answer('auf den');
    expect(right.container.querySelector('[data-right-filling]')).toBeNull();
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

  /** The Muster card of a form kind: one frame, shown twice, and no gloss the assertions read. */
  const formCard = (kind: MusterKind, frame: MusterFrame): CardDef => ({
    ...wartenAuf,
    pos: kind,
    muster: { kind, level: 'A2', order: 0, citation: 'Zeile', frames: [frame, frame] },
  });

  test('deklination: the phrase stands above the frame, the task is said, the gap has its own line', () => {
    const card = formCard('deklination', {
      from: 'ein guter Freund',
      de: 'Ich fahre mit ___ in den Urlaub.',
      answer: 'einem guten Freund',
      en: 'I am going on holiday with a good friend.',
      ru: 'Я еду в отпуск с хорошим другом.',
    });
    const { container } = render(<MusterCard card={card} frameIndex={0} onGrade={() => {}} />);
    expect(container.querySelector('[data-from]')?.textContent).toBe('ein guter Freund');
    expect(container.textContent).toContain('Setze die Wortgruppe in der richtigen Form');
    expect(container.textContent).not.toContain('einem guten Freund');
    // The sentence goes on below the gap: beside it, it would leave a phone no room to type.
    const gap = screen.getByRole('textbox');
    expect(gap.parentElement!.textContent).toBe('');
    expect(container.textContent).toContain('in den Urlaub.');
    expect(gap.getAttribute('style')).toBeNull();
    answer('einem guten Freund');
    expect(
      container.querySelector('[data-filling="correct"]')?.parentElement?.textContent,
    ).toContain('Ich fahre mit einem guten Freund in den Urlaub.');
  });

  test('praeposition: the task names the preposition and the article, and the gap is inline', () => {
    const card = formCard('praeposition', {
      de: 'Häng die Jacke bitte ___ Haken.',
      answer: 'an den',
      en: 'Please hang the jacket on the hook.',
      ru: 'Повесь куртку, пожалуйста, на крючок.',
    });
    const { container } = render(<MusterCard card={card} frameIndex={0} onGrade={() => {}} />);
    expect(container.textContent).toContain('Ergänze die Präposition, wenn nötig mit Artikel');
    expect(container.querySelector('[data-from]')).toBeNull();
    const gap = screen.getByRole('textbox');
    expect(gap.getAttribute('style')).toContain('width');
    expect(document.getElementById(gap.getAttribute('aria-describedby')!)?.textContent).toContain(
      'Präposition',
    );
  });

  test('umformung says its task and keeps its closing punctuation beside the gap; a Rektion card has no task line', () => {
    const clause = formCard('umformung', {
      from: 'Ich bin krank. Ich bleibe zu Hause.',
      de: 'Ich bleibe zu Hause, weil ___.',
      answer: 'ich krank bin',
      en: 'I am staying at home because I am ill.',
      ru: 'Я остаюсь дома, потому что болею.',
    });
    const { container } = render(<MusterCard card={clause} frameIndex={0} onGrade={() => {}} />);
    expect(screen.getByRole('textbox').parentElement!.textContent).toBe('.');
    expect(container.textContent).toContain(
      'Sag den oberen Text anders: Beende den Satz darunter.',
    );
    cleanup();
    render(<MusterCard card={wartenAuf} frameIndex={0} onGrade={() => {}} />);
    expect(screen.getByRole('textbox').hasAttribute('aria-describedby')).toBe(false);
  });
});
