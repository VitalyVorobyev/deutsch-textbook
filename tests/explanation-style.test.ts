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
  'ru-takes': 146,
  'ru-carries': 77,
  'ru-holds': 31,
  'ru-bare': 72,
  'ru-wall': 68,
  'ru-chunk': 34,
  'ru-hand': 26,
  'ru-parks': 2,
  'ru-graded': 89,
  'ru-exactly': 91,
  'ru-deck': 0,
  'uk-takes': 166,
  'uk-carries': 77,
  'uk-holds': 32,
  'uk-bare': 70,
  'uk-wall': 46,
  'uk-chunk': 33,
  'uk-hand': 22,
  'uk-parks': 1,
  'uk-graded': 88,
  'uk-exactly': 54,
  'uk-deck': 0,
  'en-carries': 216,
  'en-bare': 136,
  'en-wall': 38,
  'en-hand': 14,
  'en-parks': 13,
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
