/**
 * The presentation rule (`src/lib/card-presentation.ts`): no input-mode setting, production and
 * pattern cards typed, recognition cards read and self-graded — never dictated.
 */
import { describe, expect, test } from 'bun:test';
import { cardPresentation } from '../src/lib/card-presentation';

describe('cardPresentation', () => {
  test('a production card is always typed', () => {
    expect(cardPresentation({ dir: 'x-de' })).toBe('typed');
  });

  test('pattern cards are typed: their own components grade them', () => {
    expect(cardPresentation({ dir: 'formen' })).toBe('typed');
    expect(cardPresentation({ dir: 'muster' })).toBe('typed');
  });

  test('a recognition card is always read', () => {
    expect(cardPresentation({ dir: 'de-x' })).toBe('read');
  });
});
