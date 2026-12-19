/**
 * The presentation mix (`src/lib/card-presentation.ts`): no input-mode setting, a deterministic
 * share of recognition cards heard as dictation, production cards always typed.
 */
import { describe, expect, test } from 'bun:test';
import { cardPresentation, LISTEN_SHARE } from '../src/lib/card-presentation';
import { localDateString } from '../src/lib/local-date';
import { cardId } from '../src/lib/srs';

const recognition = (i: number) => ({
  id: cardId(`deck-${i % 7}`, `Wort${i}`, 'de-x'),
  dir: 'de-x' as const,
});

describe('cardPresentation', () => {
  test('a production card is always typed, whatever the day or device', () => {
    for (let i = 0; i < 200; i++) {
      const card = { id: cardId('deck', `Wort${i}`, 'x-de'), dir: 'x-de' as const };
      expect(cardPresentation(card, '2026-12-19', true)).toBe('typed');
      expect(cardPresentation(card, '2026-12-19', false)).toBe('typed');
    }
  });

  test('pattern cards are typed: their own components grade them', () => {
    expect(cardPresentation({ id: 'd::gehen::formen', dir: 'formen' }, '2026-12-19', true)).toBe(
      'typed',
    );
    expect(cardPresentation({ id: 'd::e1::muster', dir: 'muster' }, '2026-12-19', true)).toBe(
      'typed',
    );
  });

  test('the same card on the same day always gets the same form', () => {
    for (let i = 0; i < 500; i++) {
      const card = recognition(i);
      const first = cardPresentation(card, '2026-12-19', true);
      expect(cardPresentation(card, '2026-12-19', true)).toBe(first);
      expect(cardPresentation({ ...card }, '2026-12-19', true)).toBe(first);
    }
  });

  test('roughly LISTEN_SHARE of recognition cards are heard on a day', () => {
    const n = 4000;
    const heard = Array.from({ length: n }, (_, i) => recognition(i)).filter(
      (card) => cardPresentation(card, '2026-12-19', true) === 'listen',
    ).length;
    expect(Math.abs(heard / n - LISTEN_SHARE)).toBeLessThan(0.03);
  });

  test('the form varies across days, so a word is met both ways over time', () => {
    const days = Array.from({ length: 60 }, (_, d) => localDateString(new Date(2027, 0, 1 + d)));
    let both = 0;
    for (let i = 0; i < 200; i++) {
      const forms = new Set(days.map((day) => cardPresentation(recognition(i), day, true)));
      if (forms.size === 2) both++;
    }
    expect(both).toBeGreaterThan(190);
  });

  test('without audio a card that would be heard is read instead', () => {
    const listened = Array.from({ length: 400 }, (_, i) => recognition(i)).filter(
      (card) => cardPresentation(card, '2026-12-19', true) === 'listen',
    );
    expect(listened.length).toBeGreaterThan(0);
    for (const card of listened) expect(cardPresentation(card, '2026-12-19', false)).toBe('read');
  });
});
