/**
 * Which option lists stand in their written order. The random source is pinned to a value that
 * moves every entry, so "not shuffled" is visible in one render.
 */
import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from 'bun:test';
import { cleanup, render, screen } from '@testing-library/react';
import type { ExerciseItem, ExerciseSet as ExerciseSetData } from '@da/schema';
import { contentGraph } from '@da/content/graph';
import { sharesOptions } from '../src/lib/option-order';
import ExerciseSet from '../src/components/exercises/ExerciseSet';

let random: Mock<() => number>;
beforeEach(() => {
  localStorage.clear();
  random = spyOn(Math, 'random').mockReturnValue(0);
});
afterEach(() => {
  cleanup();
  random.mockRestore();
});

const mc = (id: string, options: string[]) =>
  ({ id, type: 'mc', prompt: `Frage ${id}`, options, correct: 0 }) as unknown as ExerciseItem;
const audio = (id: string, options: string[]) =>
  ({
    id,
    type: 'audio-comprehension',
    question: `Frage ${id}`,
    options,
    correct: 0,
    max_replays: 1,
    source: { type: 'tts', turns: [{ speaker: 'Mann', text: 'Hallo.' }] },
  }) as unknown as ExerciseItem;

/** The options of the first item, in the order they are on the screen. */
function shown(role: string, items: ExerciseItem[]): string[] {
  const first = items[0] as ExerciseItem & { options: string[] };
  render(<ExerciseSet setId="b1/test" set={{ role, items } as unknown as ExerciseSetData} />);
  return screen
    .getAllByRole('button')
    .map((button) => button.textContent!.trim())
    .filter((text) => first.options.includes(text));
}

const ADS = ['Anzeige a', 'Anzeige b', 'Anzeige c', 'keine passende Anzeige'];

describe('the order of options', () => {
  test('a list that several items of an exam set share stands as printed', () => {
    expect(shown('exam-practice', [mc('eins', ADS), mc('zwei', ADS)])).toEqual(ADS);
    cleanup();
    expect(shown('exam-practice', [audio('eins', ADS), audio('zwei', ADS)])).toEqual(ADS);
  });

  test('Richtig/Falsch and Ja/Nein stand as printed in every set', () => {
    for (const verdict of [
      ['Richtig', 'Falsch'],
      ['richtig', 'falsch'],
      ['Ja', 'Nein'],
    ]) {
      expect(shown('practice', [mc('eins', verdict)])).toEqual(verdict);
      cleanup();
      expect(shown('practice', [audio('eins', verdict)])).toEqual(verdict);
      cleanup();
    }
  });

  test('ordinary answers are shuffled, in an exam set as elsewhere', () => {
    const answers = ['um acht Uhr', 'um zehn Uhr', 'um neun Uhr'];
    const others = ['am Montag', 'am Dienstag', 'am Freitag'];
    const order = shown('exam-practice', [mc('eins', answers), mc('zwei', others)]);
    expect(order).not.toEqual(answers);
    expect(order.toSorted()).toEqual(answers.toSorted());
    cleanup();
    expect(shown('practice', [mc('eins', answers), mc('zwei', answers)])).not.toEqual(answers);
  });
});

describe('the shared lists in the corpus', () => {
  // A printed list keeps its order, so an author who writes the right answers down first, in the
  // order of the items, has printed the key: first gap, first sentence, second gap, second one.
  test('no list has its right answers in the order of the items', () => {
    const giveaways: string[] = [];
    let lists = 0;
    for (const [id, { data: set }] of contentGraph().sets) {
      if (set?.role !== 'exam-practice' || set.retired) continue;
      const answers = new Map<string, number[]>();
      for (const item of set.items) {
        if (item.type !== 'mc' && item.type !== 'audio-comprehension') continue;
        if (!sharesOptions(set, item) || item.options.length < 3) continue;
        const key = item.options.join(' | ');
        answers.set(key, [...(answers.get(key) ?? []), item.correct]);
      }
      for (const [list, correct] of answers) {
        lists += 1;
        if (correct.length > 2 && correct.every((at, i) => i === 0 || at > correct[i - 1]!))
          giveaways.push(`${id}: ${correct.join(',')} in ${list.slice(0, 60)}`);
      }
    }
    expect(lists).toBeGreaterThan(5);
    expect(giveaways).toEqual([]);
  });
});
