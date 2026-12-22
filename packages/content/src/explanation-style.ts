/**
 * The jargon the course's explanations grew, found by search (docs/authoring/explanation-style.md).
 *
 * A search finds candidates and never decides: a wall in a flat is a wall, and a person takes a
 * train. So nothing here is an error. `tests/explanation-style.test.ts` holds each count under a
 * ceiling that only moves down, and `scripts/explanation-style.ts` lists the lines for an editor.
 *
 * It reads lines, not parsed fields: each pattern is written in the words of one language, so the
 * language of a line needs no detection, and the whole corpus is read in well under a second.
 * German is the exception, because German is also the text being taught. A German pattern looks only
 * at a German half: a `de:` line, a <De> block, or the text of a B1 or B2 article outside its <En>,
 * <Ru> and <Uk> halves, because those articles explain in German. It also names the grammar word
 * beside the verb, so *er trägt eine Jacke* is no hit.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

export type StyleLang = 'ru' | 'uk' | 'en' | 'de';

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

/** Whole German words. Case counts: it tells a German noun from a verb. */
const ger = (words: string): RegExp => new RegExp(`(?<![\\p{L}-])(?:${words})(?!\\p{L})`, 'gu');

/** The YAML line of a German half. In MDX the half stands between <De> and </De>. */
const GERMAN_LINE = /^\s*(?:- )?de: /;

/** An article whose own text explains in German, outside the <En>, <Ru> and <Uk> halves. */
const GERMAN_ARTICLE = /(?:^|\/)topics\/b[12]\/[^/]+\.mdx$/;

/** A word that a German explanation makes act: the verb, the ending, the clause. */
const GRAMMAR_SUBJECT =
  '(?:Verb|Modalverb|Hilfsverb|Präfix|Partizip|Infinitiv|Nomen|Adjektiv|Artikel|Pronomen|Präposition|Endung|Konnektor|Nebensatz|Hauptsatz)';

/** What a word has in German grammar, with up to three words before it. */
const GRAMMAR_OBJECT =
  '(?:[\\p{L}-]+ ){0,3}(?:-\\p{L}+|\\p{L}*[Ee]ndung|Kasus|Dativ|Akkusativ|Genitiv|Genus|Konjunktiv|Infinitiv|Präposition|Register|Satz|Grund|Regel|Bewertung|Signal)';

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
  {
    // Both languages: one line often holds the two halves, and the words differ by a letter.
    id: 'ru-case',
    lang: 'ru',
    pattern: /(?:датив|акк?узатив|ген[иі]тив|ном[иі]натив)[а-яёіїє]*/giu,
    instead: 'the school name of the case, or the German term',
  },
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

  {
    id: 'de-takes',
    lang: 'de',
    // "Hier nimmt man den Dativ" has a person as its subject and is ordinary German.
    pattern: ger(
      `${GRAMMAR_SUBJECT} nimmt|nimmt (?:das|der|die|ein|eine) ${GRAMMAR_SUBJECT} ${GRAMMAR_OBJECT}`,
    ),
    instead: 'steht mit, hat',
  },
  {
    id: 'de-carries',
    lang: 'de',
    pattern: ger(`(?:trägt|tragen) ${GRAMMAR_OBJECT}|${GRAMMAR_SUBJECT} (?:trägt|tragen)`),
    instead: 'hat, zeigt',
  },
  {
    id: 'de-holds',
    lang: 'de',
    pattern: ger(`(?:hält|halten) (?:die|eine) Klammer|${GRAMMAR_SUBJECT} hält`),
    instead: 'steht auf Position 2, bleibt',
  },
  {
    id: 'de-bare',
    lang: 'de',
    pattern: ger(
      '(?:nackt|bloß|blank)e[nrsm]? (?:Infinitiv|Nomen|Adjektiv|Verb|Dativ|Akkusativ|Genitiv|Form|Stamm|\\p{Ll}+ ohne)',
    ),
    instead: 'ohne zu, ohne Endung, ohne Artikel',
  },
  {
    id: 'de-wall',
    lang: 'de',
    pattern: ger('Satzwand|Wand de[sr] (?:\\p{L}+ )?\\p{L}*[Ss]atzes'),
    instead: 'ganz am Ende',
  },
  {
    id: 'de-chunk',
    lang: 'de',
    pattern: ger('Chunks?|(?:als|den) Block|verklebt|angeschweißt|zusammengeschweißt'),
    instead: 'feste Verbindung',
  },
  {
    id: 'de-hand',
    lang: 'de',
    pattern: ger('Hand (?:greift|schreibt|setzt)'),
    instead: 'ein häufiger Fehler ist',
  },
  {
    id: 'de-parks',
    lang: 'de',
    pattern: ger(
      `${GRAMMAR_SUBJECT} (?:parkt|wandert|reist|rückt|springt)|(?:parkt|wandert|reist|springt) (?:nichts|(?:der|die|das) ${GRAMMAR_SUBJECT})`,
    ),
    instead: 'steht',
  },
  {
    id: 'de-graded',
    lang: 'de',
    pattern: ger('[Bb]ewertet (?:wird|werden)'),
    instead: 'sag die Regel',
  },
  {
    id: 'de-frame',
    lang: 'de',
    // "Im Rahmen einer Studie" is ordinary German.
    pattern: ger('(?<![Ii]m )(?:Satz|Präpositions|Ratschlag-)?[Rr]ahmens?'),
    instead: 'Konnektor, Wendung, Präposition',
  },
  {
    id: 'de-move',
    lang: 'de',
    pattern: ger('gesprochenen? Zug|gesprochener Zug|Züge des|Züge eine[sr]|\\p{L}*-?Gerüsts?'),
    instead: 'Schritte, Aufbau',
  },
  {
    id: 'de-signal',
    lang: 'de',
    pattern: ger(
      '(?:Kasus|Plural|Genus|Dativ|Genitiv|Hörer)signale?|Signale? für (?:Kasus|Genus|Numerus)|[Dd](?:as|ieses) Signal|mit Signal|[Ee]in Signal genügt',
    ),
    instead: 'Endung',
  },
  {
    id: 'de-count',
    lang: 'de',
    pattern: ger('[Zz]ähl(?:e|en Sie)? (?:\\p{L}+ )?die (?:Subjekte|Handelnden|Personen)'),
    instead: 'Wer handelt?',
  },
  {
    id: 'de-chapter',
    lang: 'de',
    // Not *Artikel*: that is also the word before a noun.
    pattern: ger('(?:Kapitel|Abschnitt) (?:zeigt|erklärt|stellt|fügt)'),
    instead: 'sag die Regel hier',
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
  const germanArticle = GERMAN_ARTICLE.test(file);
  let germanHalf = false;
  let otherHalf = false;
  for (const [index, line] of text.split('\n').entries()) {
    if (file.endsWith('.yaml') && line.trimStart().startsWith('#')) continue;
    if (line.includes('<De>')) germanHalf = true;
    if (/<(?:En|Ru|Uk)>/.test(line)) otherHalf = true;
    const german = germanHalf || GERMAN_LINE.test(line) || (germanArticle && !otherHalf);
    if (line.includes('</De>')) germanHalf = false;
    if (/<\/(?:En|Ru|Uk)>/.test(line)) otherHalf = false;
    for (const { id, lang, pattern } of STYLE_PATTERNS) {
      if (lang === 'de' && !german) continue;
      for (const match of line.matchAll(pattern))
        hits.push({
          id,
          file,
          line: index + 1,
          text: line.slice(Math.max(0, match.index - 60), match.index + 80).trim(),
        });
    }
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
