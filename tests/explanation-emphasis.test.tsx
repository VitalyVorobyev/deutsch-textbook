/**
 * `*wenn*` in an explanation is emphasis, in the learner app and in the editorial preview alike.
 *
 * The asterisk also marks an incorrect form (`never *getelefoniert`), so the rule is held twice:
 * on inline cases, and on every explanation of the corpus — where the only asterisks a learner may
 * still see are the ones in front of an incorrect form.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { contentGraph } from '@da/content/graph';
import { emphasize } from '@da/renderers/emphasis';
import { ExerciseSetPreview } from '@da/renderers/exercises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { Feedback } from '../src/components/exercises/shared';

afterEach(cleanup);

const html = (text: string) => {
  const { container } = render(<p>{emphasize(text)}</p>);
  const out = container.firstElementChild!.innerHTML;
  cleanup();
  return out;
};

describe('emphasize', () => {
  const cases: [string, string, string][] = [
    ['a pair', 'After *wenn* the verb.', 'After <em lang="de">wenn</em> the verb.'],
    ['one letter', '*e* or *er*', '<em lang="de">e</em> or <em lang="de">er</em>'],
    ['stress in the own language', 'слово *не* здесь', 'слово <em>не</em> здесь'],
    ['a double mark', 'that **I** get it', 'that <strong>I</strong> get it'],
    [
      'a double mark inside a pair',
      '*Übrigens **habe** ich …*.',
      '<em lang="de">Übrigens <strong>habe</strong> ich …</em>.',
    ],
    ['an incorrect form', 'never *ich gehe.', 'never *ich gehe.'],
    ['two incorrect forms', 'not *muss um and not *muss.', 'not *muss um and not *muss.'],
    [
      'an incorrect form before a pair',
      '*sie willt, but *will*',
      '*sie willt, but <em lang="de">will</em>',
    ],
    ['spaces inside the marks', '2 * 3 * 4', '2 * 3 * 4'],
    ['a line break', '*eins\nzwei*', '*eins\nzwei*'],
    ['no marks', 'Plain.', 'Plain.'],
  ];
  for (const [name, given, expected] of cases) test(name, () => expect(html(given)).toBe(expected));
});

describe('where explanations are shown', () => {
  const explain = { en: 'After *wenn* the verb goes last.', ru: 'После *wenn* глагол в конце.' };

  for (const correct of [true, false])
    test(`feedback on a ${correct ? 'right' : 'wrong'} answer`, () => {
      const { container } = render(<Feedback correct={correct} explain={explain} lang="en" />);
      expect(container.querySelector('em[lang="de"]')?.textContent).toBe('wenn');
      expect(container.textContent).not.toContain('*');
    });

  test('the editorial preview', () => {
    const { container } = render(
      <ExerciseSetPreview value={{ items: [{ id: 'i', type: 'mc', explain }] }} language="ru" />,
    );
    expect(container.querySelector('em[lang="de"]')?.textContent).toBe('wenn');
  });
});

test('every explanation of the corpus shows no asterisk except before an incorrect form', () => {
  const graph = contentGraph();
  const explanations: string[] = [];
  const collect = (value: unknown, inExplain: boolean): void => {
    if (typeof value === 'string') {
      if (inExplain && value.includes('*')) explanations.push(value);
    } else if (value && typeof value === 'object')
      for (const [key, child] of Object.entries(value))
        collect(child, inExplain || key === 'explain');
  };
  for (const dir of ['exercises', 'reading'])
    for (const file of new Bun.Glob(`content/${dir}/**/*.yaml`).scanSync(graph.root))
      collect(parse(readFileSync(join(graph.root, file), 'utf8')), false);

  expect(explanations.length).toBeGreaterThan(0);
  const wrong = explanations.filter((text) => {
    const { container } = render(<p>{emphasize(text)}</p>);
    const shown = container.textContent!;
    cleanup();
    // An incorrect form: the asterisk follows a space and touches the German word after it.
    return shown.replace(/(?:^|\s)\*(?=[A-Za-zÄÖÜäöüß])/g, '').includes('*');
  });
  expect(wrong).toEqual([]);
  // Every exercise and reading file is parsed: about 3 s here, more on a shared runner.
}, 30_000);
