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
  'ru-takes': 64,
  'ru-carries': 29,
  'ru-holds': 12,
  'ru-bare': 20,
  'ru-wall': 64,
  'ru-chunk': 20,
  'ru-hand': 2,
  'ru-parks': 2,
  'ru-graded': 4,
  'ru-exactly': 28,
  'ru-deck': 0,
  'uk-takes': 71,
  'uk-carries': 27,
  'uk-holds': 12,
  'uk-bare': 20,
  'uk-wall': 42,
  'uk-chunk': 20,
  'uk-hand': 2,
  'uk-parks': 1,
  'uk-graded': 3,
  'uk-exactly': 19,
  'uk-deck': 0,
  'uk-accusative': 0,
  'en-carries': 60,
  'en-bare': 32,
  'en-wall': 34,
  'en-hand': 2,
  'en-parks': 13,
  'en-graded': 0,
  'en-deck': 0,
  'de-takes': 1,
  'de-carries': 11,
  'de-holds': 1,
  'de-bare': 3,
  'de-wall': 1,
  'de-chunk': 0,
  'de-hand': 0,
  'de-parks': 2,
  'de-graded': 2,
  'de-frame': 11,
  'de-move': 3,
  'de-signal': 2,
  'de-count': 1,
  'de-chapter': 0,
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
  expect(ids('uk: "пан", ru: "в аккузативе", uk: "в акузативі"')).toEqual([]);
  expect(ids('ru: "в аккузативе", uk: "в аккузативі"')).toEqual(['uk-accusative']);
  expect(ids('# the bare form at the wall')).toEqual([]);
  expect(ids('# the bare form', 'x.mdx')).toEqual(['en-bare']);
});

test('a German pattern needs a German line and a grammar word', () => {
  const ids = (text: string) => styleHits(`      de: "${text}"`, 'x.yaml').map((hit) => hit.id);
  const jargon: Record<string, string[]> = {
    'de-takes': ['Das Verb nimmt den Dativ.', 'Hier nimmt das Adjektiv die Endung -en.'],
    'de-carries': ['Das Adjektiv trägt die Endung.', 'werden trägt den Satz.'],
    'de-holds': ['Das Passiv hält die Klammer.'],
    'de-bare': ['Danach steht der bloße Infinitiv.', 'nie ein nacktes statt ohne zu'],
    'de-wall': ['die Wand des Nebensatzes', 'Das Verb steht an der Satzwand.'],
    'de-chunk': ['Lern das als Chunk.', 'Verb und Präposition sind verklebt.'],
    'de-hand': ['Die Hand schreibt gern den Dativ.'],
    'de-parks': ['Das Verb wandert ans Ende.'],
    'de-graded': ['Bewertet wird die Endung.'],
    'de-frame': ['Der Rahmen legt den Kasus fest.'],
    'de-move': ['der gesprochene Zug, auf dem diese Einheit steht'],
    'de-signal': ['Das -m ist ein Kasussignal.'],
    'de-count': ['Zähl die Subjekte.'],
    'de-chapter': ['Das Kapitel zeigt beide Formen.'],
  };
  expect(Object.keys(jargon)).toEqual(
    STYLE_PATTERNS.filter(({ lang }) => lang === 'de').map(({ id }) => id),
  );
  for (const [id, lines] of Object.entries(jargon))
    for (const line of lines) expect([line, ids(line)]).toEqual([line, [id]]);

  const ordinary = [
    'Er trägt eine Jacke und nimmt den Bus.',
    'Wer trägt die Kosten?',
    'In einem Bericht nimmt man den Genitiv.',
    'Die Wand im Flur ist feucht.',
    'Im Rahmen einer Studie wurden tausend Erwachsene befragt.',
    'Der Zug fährt ab, und das Kind springt auf.',
    'Das ist bloß eine Vermutung.',
    'Gib mir die Hand.',
    'Der Artikel zeigt den Kasus.',
  ];
  for (const line of ordinary) expect([line, ids(line)]).toEqual([line, []]);

  const article = 'Der Rahmen fehlt.\n<De>\nDer Rahmen fehlt.\n</De>\nDer Rahmen fehlt.';
  expect(styleHits(article, 'x.mdx').map((hit) => hit.line)).toEqual([3]);

  // The German an item teaches stands under other keys.
  expect(styleHits('    answer: "Bewertet wird nur der Text."', 'x.yaml')).toEqual([]);
});
