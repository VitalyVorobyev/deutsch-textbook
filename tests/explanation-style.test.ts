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
  'ru-takes': 44,
  'ru-carries': 12,
  'ru-holds': 5,
  'ru-bare': 2,
  'ru-wall': 64,
  'ru-chunk': 12,
  'ru-hand': 1,
  'ru-parks': 2,
  'ru-graded': 3,
  'ru-exactly': 14,
  'ru-case': 0,
  'ru-deck': 0,
  'uk-takes': 51,
  'uk-carries': 8,
  'uk-holds': 5,
  'uk-bare': 2,
  'uk-wall': 42,
  'uk-chunk': 12,
  'uk-hand': 1,
  'uk-parks': 1,
  'uk-graded': 2,
  'uk-exactly': 13,
  'uk-deck': 0,
  'en-carries': 30,
  'en-bare': 8,
  'en-wall': 34,
  'en-hand': 2,
  'en-parks': 13,
  'en-graded': 0,
  'en-deck': 0,
  'de-takes': 0,
  'de-carries': 0,
  'de-holds': 0,
  'de-bare': 0,
  'de-wall': 0,
  'de-chunk': 0,
  'de-hand': 0,
  'de-parks': 0,
  'de-graded': 2,
  'de-frame': 0,
  'de-move': 2,
  'de-signal': 0,
  'de-count': 0,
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
  expect(ids('ru: "в винительном падеже", uk: "у знахідному відмінку"')).toEqual([]);
  expect(ids('ru: "в аккузативе", uk: "у дативі"')).toEqual(['ru-case', 'ru-case']);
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
    'de-chunk': [
      'Lern das als Chunk.',
      'Verb und Präposition sind verklebt.',
      'Lern die Wörter als Block.',
    ],
    'de-hand': ['Die Hand schreibt gern den Dativ.'],
    'de-parks': ['Das Verb wandert ans Ende.', 'Danach wandert das Verb ans Ende.'],
    'de-graded': ['Bewertet wird die Endung.'],
    'de-frame': ['Der Rahmen legt den Kasus fest.'],
    'de-move': ['der gesprochene Zug, auf dem diese Einheit steht'],
    'de-signal': ['Das -m ist ein Kasussignal.', 'Das Signal steht am Artikel.'],
    'de-count': ['Zähl die Subjekte.', 'Zählen Sie die Subjekte.'],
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
    'Auch ein fehlendes Signal ist ein Signal.',
    'Der Artikel zeigt den Kasus.',
  ];
  for (const line of ordinary) expect([line, ids(line)]).toEqual([line, []]);

  const article = 'Der Rahmen fehlt.\n<De>\nDer Rahmen fehlt.\n</De>\nDer Rahmen fehlt.';
  expect(styleHits(article, 'x.mdx').map((hit) => hit.line)).toEqual([3]);

  // A B1 or B2 article explains in German outside its <En>, <Ru> and <Uk> halves.
  const germanFirst = 'Der Rahmen fehlt.\n<En>\nDer Rahmen fehlt.\n</En>\nDer Rahmen fehlt.';
  const lines = (file: string) => styleHits(germanFirst, file).map((hit) => hit.line);
  expect(lines('content/topics/b2/x.mdx')).toEqual([1, 5]);
  expect(lines('content/topics/a2/x.mdx')).toEqual([]);

  // The German an item teaches stands under other keys.
  expect(styleHits('    answer: "Bewertet wird nur der Text."', 'x.yaml')).toEqual([]);
});
