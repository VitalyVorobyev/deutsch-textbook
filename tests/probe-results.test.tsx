/**
 * ProbeResults renders one summary line — held checks of all checks taken — and, behind a
 * closed fold, one plain link per topic whose checks did not hold. Nothing before the first
 * check. `useUiLang` is not involved: the strings follow the explanation language.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { ProbeResults } from '../src/components/progress/ProbeResults';
import type { ProbeFamily } from '../src/lib/probes';
import type { Attempt } from '../src/lib/store';

afterEach(cleanup);

const at = (day: number, hour: number) => new Date(2026, 5, day, hour).getTime();

function family(setId: string, topicId: string): ProbeFamily {
  return {
    setId,
    topicId,
    outcomes: ['o'],
    focus: 'f',
    armingItemKeys: [`${topicId}::x`],
    items: [
      { id: 'variant-a', outcomes: ['o'] },
      { id: 'variant-b', outcomes: ['o'] },
      { id: 'variant-c', outcomes: ['o'] },
    ],
  };
}

function attempt(setId: string, itemId: string, ts: number, correct: boolean): Attempt {
  return { setId, itemId, ts, correct, itemType: 'translate', given: '', outcomes: [] };
}

const akk = family('a1/probe-akkusativ', 'akkusativ');
const akk2 = family('a1/probe-akkusativ-2', 'akkusativ');
const dat = family('a1/probe-dativ', 'dativ');
const labels = { [akk.setId]: 'Akkusativ', [akk2.setId]: 'Akkusativ', [dat.setId]: 'Dativ' };
const topicPaths = { akkusativ: '/topics/a1/akkusativ', dativ: '/topics/a1/dativ' };

const props = (families: ProbeFamily[], attempts: Attempt[], lang: 'en' | 'ru' | 'uk' | 'de') => ({
  families,
  labels,
  topicPaths,
  attempts,
  lang,
});

describe('ProbeResults', () => {
  test('renders nothing before any check is taken', () => {
    const { container } = render(<ProbeResults {...props([akk], [], 'en')} />);
    expect(container.innerHTML).toBe('');
  });

  test('one summary line, no fold when every check held', () => {
    const attempts = [attempt(akk.setId, 'variant-a', at(1, 9), true)];
    const { container } = render(<ProbeResults {...props([akk], attempts, 'en')} />);
    expect(container.textContent).toBe('Held after a pause: 1 of 1');
    expect(container.querySelector('details')).toBeNull();
  });

  test('failed topics sit behind a closed fold, one link per topic', () => {
    const attempts = [
      attempt(akk.setId, 'variant-a', at(1, 9), false),
      attempt(akk2.setId, 'variant-a', at(2, 9), false),
      attempt(dat.setId, 'variant-a', at(3, 9), true),
    ];
    const { container } = render(<ProbeResults {...props([akk, akk2, dat], attempts, 'en')} />);
    expect(container.textContent).toContain('Held after a pause: 1 of 3');
    const details = container.querySelector('details')!;
    expect(details.hasAttribute('open')).toBe(false);
    expect(details.querySelector('summary')!.textContent).toContain('Topics to practise (1)');
    const links = [...details.querySelectorAll('a')];
    expect(links.length).toBe(1);
    expect(links[0]!.getAttribute('href')).toBe('/topics/a1/akkusativ');
    expect(links[0]!.textContent).toBe('Akkusativ');
    // no stage chips, dates or badges
    expect(container.textContent).not.toMatch(/✓|✗|due|\dd\b/);
  });

  test('every explanation language has its own text', () => {
    const attempts = [
      attempt(akk.setId, 'variant-a', at(1, 9), false),
      attempt(dat.setId, 'variant-a', at(3, 9), true),
    ];
    const expected = {
      en: ['Held after a pause: 1 of 2', 'Topics to practise (1)'],
      ru: ['Удержалось после перерыва: 1 из 2', 'Темы для повторения (1)'],
      uk: ['Втрималося після перерви: 1 із 2', 'Теми для повторення (1)'],
      de: ['Nach einer Pause noch gewusst: 1 von 2', 'Themen zum Üben (1)'],
    } as const;
    for (const lang of ['en', 'ru', 'uk', 'de'] as const) {
      const { container } = render(<ProbeResults {...props([akk, dat], attempts, lang)} />);
      expect(container.textContent).toContain(expected[lang][0]);
      expect(container.textContent).toContain(expected[lang][1]);
      cleanup();
    }
  });
});
