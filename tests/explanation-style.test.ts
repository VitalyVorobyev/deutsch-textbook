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
  'ru-takes': 474,
  'ru-carries': 186,
  'ru-holds': 115,
  'ru-bare': 217,
  'ru-wall': 155,
  'ru-chunk': 56,
  'ru-hand': 43,
  'ru-parks': 5,
  'ru-graded': 284,
  'ru-exactly': 317,
  'ru-deck': 545,
  'uk-takes': 508,
  'uk-carries': 191,
  'uk-holds': 116,
  'uk-bare': 212,
  'uk-wall': 133,
  'uk-chunk': 52,
  'uk-hand': 37,
  'uk-parks': 4,
  'uk-graded': 282,
  'uk-exactly': 192,
  'uk-deck': 545,
  'en-carries': 480,
  'en-bare': 350,
  'en-wall': 104,
  'en-hand': 39,
  'en-parks': 24,
  'en-graded': 247,
  'en-deck': 606,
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
