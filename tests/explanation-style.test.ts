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
  'ru-takes': 395,
  'ru-carries': 167,
  'ru-holds': 97,
  'ru-bare': 199,
  'ru-wall': 155,
  'ru-chunk': 54,
  'ru-hand': 43,
  'ru-parks': 5,
  'ru-graded': 284,
  'ru-exactly': 274,
  'ru-deck': 336,
  'uk-takes': 422,
  'uk-carries': 172,
  'uk-holds': 98,
  'uk-bare': 192,
  'uk-wall': 133,
  'uk-chunk': 50,
  'uk-hand': 37,
  'uk-parks': 4,
  'uk-graded': 282,
  'uk-exactly': 175,
  'uk-deck': 336,
  'en-carries': 422,
  'en-bare': 328,
  'en-wall': 104,
  'en-hand': 38,
  'en-parks': 24,
  'en-graded': 247,
  'en-deck': 395,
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
