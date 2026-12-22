/**
 * The jargon the course's explanations grew, found by search (docs/authoring/explanation-style.md).
 *
 * A search finds candidates and never decides: a wall in a flat is a wall, and a person takes a
 * train. So nothing here is an error. `tests/explanation-style.test.ts` holds each count under a
 * ceiling that only moves down, and `scripts/explanation-style.ts` lists the lines for an editor.
 *
 * It reads lines, not parsed fields: each pattern is written in the words of one language, so the
 * language of a line needs no detection, and the whole corpus is read in well under a second.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

export type StyleLang = 'ru' | 'uk' | 'en';

export interface StylePattern {
  id: string;
  lang: StyleLang;
  pattern: RegExp;
  /** What to write instead, in a word or two. The guide has the whole table. */
  instead: string;
}

/** A whole Cyrillic word: `\b` knows only ASCII letters. */
const cyr = (words: string): RegExp =>
  new RegExp(`(?<![а-яёіїєґ'’])(?:${words})(?![а-яёіїєґ'’])`, 'giu');

export const STYLE_PATTERNS: readonly StylePattern[] = [
  { id: 'ru-takes', lang: 'ru', pattern: cyr('берёт|берут'), instead: 'употребляется с, имеет' },
  { id: 'ru-carries', lang: 'ru', pattern: cyr('несёт|несут'), instead: 'имеет, выражает' },
  { id: 'ru-holds', lang: 'ru', pattern: cyr('держит|держат'), instead: 'стоит, сохраняет' },
  {
    id: 'ru-bare',
    lang: 'ru',
    pattern: cyr('гол(?:ый|ая|ое|ые|ого|ому|ым|ых|ыми|ой|ую)'),
    instead: 'без окончания, без zu, без артикля',
  },
  { id: 'ru-wall', lang: 'ru', pattern: cyr('стен(?:а|ы|е|у|ой)'), instead: 'в самом конце' },
  {
    id: 'ru-chunk',
    lang: 'ru',
    pattern: cyr('кус(?:ок|ка|ку|ком|ке|ки|ков)|приварен[а-я]*|сваривает'),
    instead: 'сочетание',
  },
  {
    id: 'ru-hand',
    lang: 'ru',
    pattern: cyr('рука (?:сама )?(?:тянется|пишет|ставит)'),
    instead: 'хочется сказать',
  },
  { id: 'ru-parks', lang: 'ru', pattern: cyr('паркует[а-я]*|паркуют[а-я]*'), instead: 'стоит' },
  {
    id: 'ru-graded',
    lang: 'ru',
    pattern: cyr('оценивается|оцениваются'),
    instead: 'главное здесь',
  },
  { id: 'ru-exactly', lang: 'ru', pattern: cyr('ровно'), instead: 'так же, как' },
  { id: 'ru-deck', lang: 'ru', pattern: /из колоды `/gu, instead: 'name the word' },

  { id: 'uk-takes', lang: 'uk', pattern: cyr('бере|беруть'), instead: 'вживається з, має' },
  { id: 'uk-carries', lang: 'uk', pattern: cyr('несе|несуть'), instead: 'має, виражає' },
  { id: 'uk-holds', lang: 'uk', pattern: cyr('тримає|тримають'), instead: 'стоїть, зберігає' },
  {
    id: 'uk-bare',
    lang: 'uk',
    pattern: cyr('гол(?:ий|а|е|і|ого|ому|им|их|ими|ої|у)'),
    instead: 'без закінчення, без zu, без артикля',
  },
  { id: 'uk-wall', lang: 'uk', pattern: cyr('стін(?:а|и|і|у|ою)'), instead: 'у самому кінці' },
  {
    id: 'uk-chunk',
    lang: 'uk',
    pattern: cyr('шмат(?:ок|ка|ку|ком|ки|ків)|приварен[а-яіїє]*|зварює'),
    instead: 'сполучення',
  },
  {
    id: 'uk-hand',
    lang: 'uk',
    pattern: cyr('рука (?:сама )?(?:тягнеться|пише|ставить)'),
    instead: 'хочеться сказати',
  },
  {
    id: 'uk-parks',
    lang: 'uk',
    pattern: cyr('паркує[а-яіїє]*|паркують[а-яіїє]*'),
    instead: 'стоїть',
  },
  {
    id: 'uk-graded',
    lang: 'uk',
    pattern: cyr('оцінюється|оцінюються'),
    instead: 'головне тут',
  },
  { id: 'uk-exactly', lang: 'uk', pattern: cyr('рівно'), instead: 'так само, як' },
  { id: 'uk-deck', lang: 'uk', pattern: /з колоди `/gu, instead: 'name the word' },

  { id: 'en-carries', lang: 'en', pattern: /\bcarr(?:y|ies)\b/gi, instead: 'has, shows' },
  { id: 'en-bare', lang: 'en', pattern: /\bbare\b/gi, instead: 'without an ending / zu / article' },
  {
    id: 'en-wall',
    lang: 'en',
    pattern: /\bthe (?:very )?wall\b/gi,
    instead: 'the end of the clause',
  },
  { id: 'en-hand', lang: 'en', pattern: /\bthe hand\b/gi, instead: 'it is tempting to say' },
  { id: 'en-parks', lang: 'en', pattern: /\bpark(?:s|ed)\b/gi, instead: 'stands' },
  { id: 'en-graded', lang: 'en', pattern: /\bgraded (?:is|are)\b/gi, instead: 'what matters is' },
  {
    id: 'en-deck',
    lang: 'en',
    pattern: /\b(?:deck|from|in) `[a-z0-9-]+`/g,
    instead: 'name the word',
  },
];

export interface StyleHit {
  id: string;
  file: string;
  line: number;
  text: string;
}

/** Every `.yaml` and `.mdx` file under `path` (a file or a folder), in a stable order. */
function contentFiles(path: string): string[] {
  if (/\.(yaml|mdx)$/.test(path)) return [path];
  return readdirSync(path, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(yaml|mdx)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

/** The lines of `text` that use a pattern. A YAML comment is written for editors, so it is skipped. */
export function styleHits(text: string, file: string): StyleHit[] {
  const hits: StyleHit[] = [];
  for (const [index, line] of text.split('\n').entries()) {
    if (file.endsWith('.yaml') && line.trimStart().startsWith('#')) continue;
    for (const { id, pattern } of STYLE_PATTERNS)
      for (const match of line.matchAll(pattern))
        hits.push({
          id,
          file,
          line: index + 1,
          text: line.slice(Math.max(0, match.index - 60), match.index + 80).trim(),
        });
  }
  return hits;
}

export function explanationStyleHits(
  root: string,
  paths: readonly string[] = ['content'],
): StyleHit[] {
  return paths
    .flatMap((path) => contentFiles(join(root, path)))
    .flatMap((file) => styleHits(readFileSync(file, 'utf8'), relative(root, file)));
}
