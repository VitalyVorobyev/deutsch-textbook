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
  'ru-takes': 217,
  'ru-carries': 97,
  'ru-holds': 39,
  'ru-bare': 118,
  'ru-wall': 89,
  'ru-chunk': 45,
  'ru-hand': 30,
  'ru-parks': 2,
  'ru-graded': 103,
  'ru-exactly': 146,
  'ru-deck': 0,
  'uk-takes': 238,
  'uk-carries': 98,
  'uk-holds': 40,
  'uk-bare': 114,
  'uk-wall': 67,
  'uk-chunk': 43,
  'uk-hand': 24,
  'uk-parks': 1,
  'uk-graded': 101,
  'uk-exactly': 86,
  'uk-deck': 0,
  'en-carries': 273,
  'en-bare': 222,
  'en-wall': 56,
  'en-hand': 14,
  'en-parks': 16,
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
