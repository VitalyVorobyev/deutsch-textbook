/**
 * The two daily new-card budgets as stored per profile (src/lib/prefs.ts): words under
 * `da:newcards:<profileId>`, Formen and Muster under `da:newpatterncards:<profileId>`, each read
 * back through its own choice list, so neither setting can change the other's family.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  getDailyNewCards,
  getDailyNewCardsFor,
  getDailyNewPatternCards,
  newCardsKeyFor,
  newPatternCardsKeyFor,
  setDailyNewCards,
  setDailyNewPatternCards,
} from '../src/lib/prefs';
import { __resetProfileStateCacheForTests } from '../src/lib/profile';

function useProfile(id: string): void {
  localStorage.setItem(
    'da:profiles',
    JSON.stringify([
      { id: 'one', label: 'One' },
      { id: 'two', label: 'Two' },
    ]),
  );
  localStorage.setItem('da:profile', id);
  __resetProfileStateCacheForTests();
}

describe('the daily budgets per profile', () => {
  beforeEach(() => {
    localStorage.clear();
    useProfile('one');
  });
  afterEach(() => {
    localStorage.clear();
    __resetProfileStateCacheForTests();
  });

  test('nothing stored reads as each family’s default', () => {
    expect(getDailyNewCards()).toBe(15);
    expect(getDailyNewPatternCards()).toBe(5);
    expect(getDailyNewCardsFor('vocab')).toBe(15);
    expect(getDailyNewCardsFor('pattern')).toBe(5);
  });

  test('each family keeps its own choice, under its own per-profile key', () => {
    setDailyNewPatternCards(20);
    expect(localStorage.getItem(newPatternCardsKeyFor('one'))).toBe('20');
    expect(getDailyNewCardsFor('pattern')).toBe(20);
    expect(getDailyNewCardsFor('vocab')).toBe(15);
    setDailyNewCards(40);
    expect(localStorage.getItem(newCardsKeyFor('one'))).toBe('40');
    expect(getDailyNewCardsFor('vocab')).toBe(40);
    expect(getDailyNewCardsFor('pattern')).toBe(20);
    // another profile on the same device has its own budgets
    useProfile('two');
    expect(getDailyNewCardsFor('vocab')).toBe(15);
    expect(getDailyNewCardsFor('pattern')).toBe(5);
  });

  test('a stale or hand-edited stored value falls back to the default', () => {
    localStorage.setItem(newPatternCardsKeyFor('one'), '7');
    localStorage.setItem(newCardsKeyFor('one'), '12');
    expect(getDailyNewPatternCards()).toBe(5);
    expect(getDailyNewCards()).toBe(15);
  });

  test('the retired word choice 25 reads as 30, not as the default', () => {
    localStorage.setItem(newCardsKeyFor('one'), '25');
    expect(getDailyNewCards()).toBe(30);
  });

  test('changing either budget tells the open counts to re-plan', () => {
    const seen: unknown[] = [];
    const onChange = (e: Event) => seen.push((e as CustomEvent).detail);
    window.addEventListener('da:newcardschange', onChange);
    try {
      setDailyNewCards(30);
      setDailyNewPatternCards(10);
    } finally {
      window.removeEventListener('da:newcardschange', onChange);
    }
    expect(seen).toEqual([30, 10]);
  });
});
