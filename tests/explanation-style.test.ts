/**
 * The jargon of the explanations may only shrink (docs/authoring/explanation-style.md).
 *
 * A ceiling is the count of candidate lines, `bun scripts/explanation-style.ts`. Literal uses are
 * in it, so zero is not the goal. Lower a ceiling in the change that lowers its count; never raise
 * one to let new text through: write the sentence plainly instead.
 */
import { expect, test } from 'bun:test';
import { explanationStyleHits, STYLE_PATTERNS, styleHits } from '@da/content/explanation-style';
import { repoRoot } from '@da/content/repo-root';

const CEILINGS: Record<string, number> = {
  'ru-takes': 156,
  'ru-carries': 80,
  'ru-holds': 31,
  'ru-bare': 76,
  'ru-wall': 70,
  'ru-chunk': 34,
  'ru-hand': 26,
  'ru-parks': 2,
  'ru-graded': 89,
  'ru-exactly': 101,
  'ru-deck': 0,
  'uk-takes': 176,
  'uk-carries': 80,
  'uk-holds': 32,
  'uk-bare': 74,
  'uk-wall': 48,
  'uk-chunk': 33,
  'uk-hand': 22,
  'uk-parks': 1,
  'uk-graded': 88,
  'uk-exactly': 58,
  'uk-deck': 0,
  'en-carries': 233,
  'en-bare': 154,
  'en-wall': 40,
  'en-hand': 14,
  'en-parks': 14,
  'en-graded': 84,
  'en-deck': 0,
};

test('no jargon pattern grows past its ceiling', () => {
  const hits = explanationStyleHits(repoRoot());
  const over = STYLE_PATTERNS.flatMap(({ id, instead }) => {
    const count = hits.filter((hit) => hit.id === id).length;
    return count > CEILINGS[id]!
      ? [`${id}: ${count} lines, ceiling ${CEILINGS[id]}. Write: ${instead}`]
      : [];
  });
  expect(over).toEqual([]);
});

test('every pattern has a ceiling', () => {
  expect(Object.keys(CEILINGS)).toEqual(STYLE_PATTERNS.map((pattern) => pattern.id));
});

test('a pattern matches whole words, in explanation lines only', () => {
  const ids = (line: string, file = 'x.yaml') => styleHits(line, file).map((hit) => hit.id);
  expect(ids('ru: "глагол берёт окончание у стены"')).toEqual(['ru-takes', 'ru-wall']);
  expect(ids('ru: "одинаковый голос, растение"')).toEqual([]);
  expect(ids('uk: "дієслово бере закінчення"')).toEqual(['uk-takes']);
  expect(ids('# the bare form at the wall')).toEqual([]);
  expect(ids('# the bare form', 'x.mdx')).toEqual(['en-bare']);
});
