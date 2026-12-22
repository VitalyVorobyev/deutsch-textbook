/**
 * The shape of the two Muster kinds that ask for a form (ADR 0034): a Deklination gap is its
 * phrase in another case, a Präposition gap is a preposition with its article.
 *
 * What these checks cannot see, by construction: whether the case is the one the sentence needs,
 * whether a changed noun ending is the plural of a noun whose oblique singular looks the same
 * (*die Frau* → *den Frauen*), and whether another preposition would be just as natural. They are
 * tripwires for a new word, a swapped article and a filling that is no form at all; the reading of
 * each frame stays with a reviewer.
 *
 * Pure. `opensSentence` says that the gap stands at the start of a sentence, where the frame and
 * not the pattern gives the first word its capital (`gapOpensSentence`, src/lib/typing.ts).
 */

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const isCapitalised = (s: string) => /^\p{Lu}/u.test(s);

// ---------------------------------------------------------------------------
// Deklination
// ---------------------------------------------------------------------------

const DEFINITE = new Set(['der', 'die', 'das', 'den', 'dem', 'des']);

/**
 * The article word a form belongs to, in its uninflected shape (*einem* → *ein*, *diesen* →
 * *dies*, *eurem* → *euer*), or undefined for a word that is no article word. The polite *Ihr*
 * is another word than *ihr*. *solch-* counts as an adjective: it stands after an article (*ein
 * solches Problem*) and declines like one.
 */
function articleWord(word: string): string | undefined {
  if (DEFINITE.has(word)) return 'der';
  const [, stem] =
    /^(ein|kein|mein|dein|sein|ihr|Ihr|dies|jed|jen|welch|manch|all)(?:e|en|em|er|es)?$/.exec(
      word,
    ) ?? [];
  if (stem) return stem;
  if (/^unse?r(?:e|en|em|er|es|n|m)?$/.test(word)) return 'unser';
  if (/^eue?r(?:e|en|em|er|es|n|m)?$/.test(word)) return 'euer';
  return undefined;
}

/** What a noun adds in another case: genitive *-(e)s*, weak *-(e)n* and *-(e)ns*, dative plural *-n*. */
const NOUN_ENDINGS = ['s', 'es', 'ses', 'n', 'en', 'ns', 'ens'];

/** An adjective's or participle's stem, or undefined for a word without an adjective ending. */
const adjectiveStem = (word: string) => /^(.{2,}?)(?:e|en|em|er|es)$/.exec(word)?.[1];

/** Whether `filling` is `source` in the same or another case, neither of them an article word. */
function sameWord(source: string, filling: string): boolean {
  if (source === filling) return true;
  if (isCapitalised(source) && NOUN_ENDINGS.some((ending) => source + ending === filling))
    return true;
  // An adjective, a participle, or a noun declined like one (*ein Angestellter* → *einem
  // Angestellten*). Such a noun changes to -en or -em alone, which keeps *Kinder* from *Kindes*.
  if (isCapitalised(source) && !/e[nm]$/.test(filling)) return false;
  const stem = adjectiveStem(source);
  return stem !== undefined && stem === adjectiveStem(filling);
}

/** Whether a phrase in the nominative is masculine singular: the row whose accusative differs. */
function isMasculineNominative(phrase: readonly string[]): boolean {
  if (/^(?:der|dieser|jeder|jener|welcher|mancher)$/.test(phrase[0] ?? '')) return true;
  const adjective = phrase[phrase.findIndex((word, i) => i > 0 && isCapitalised(word)) - 1];
  return (
    adjective !== undefined && articleWord(adjective) === undefined && adjective.endsWith('er')
  );
}

export interface DeklinationFrame {
  /** the phrase in the nominative */
  from: string;
  /** one filling of the gap: `answer`, or a member of `accept` */
  filling: string;
  /** the entry's citation form, which names the case of its row */
  citation: string;
  opensSentence: boolean;
}

/**
 * Why a filling is not its phrase in the case of the entry's row, or undefined when nothing
 * contradicts it.
 *
 * A filling that equals the phrase trains nothing, so it is refused unless the citation form names
 * the nominative, or an accusative that looks like it (every one but the masculine singular).
 */
export function deklinationProblem(frame: DeklinationFrame): string | undefined {
  const source = words(frame.from);
  const filling = words(frame.filling);
  if (frame.opensSentence && filling[0] && !isCapitalised(source[0] ?? ''))
    filling[0] = lowerFirst(filling[0]);

  const articles = source.filter((word) => articleWord(word) !== undefined);
  if (articles.length > 1)
    return `the phrase "${frame.from}" has more than one article word (${articles.join(', ')})`;
  if (source.length !== filling.length)
    return (
      `the filling "${frame.filling}" has ${filling.length} words and the phrase "${frame.from}" ` +
      `${source.length}; the gap is the whole phrase, article included, and nothing else`
    );
  for (const [i, word] of source.entries()) {
    const other = filling[i]!;
    const [article, otherArticle] = [articleWord(word), articleWord(other)];
    if (article !== otherArticle)
      return `the filling "${frame.filling}" has "${other}" for "${word}"; the article word never changes`;
    if (article === undefined && !sameWord(word, other))
      return `the filling "${frame.filling}" has "${other}", which is no form of "${word}" in the phrase`;
  }
  if (source.join(' ') === filling.join(' ')) {
    const nominative = /\bNom(?:inativ)?\b/.test(frame.citation);
    const accusative = /\bAkk(?:usativ)?\b/.test(frame.citation) && !isMasculineNominative(source);
    if (!nominative && !accusative)
      return (
        `the filling "${frame.filling}" is the phrase in from unchanged; only an entry whose ` +
        'citation form names the Nominativ, or an Akkusativ that looks like it, may ask that'
      );
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Präposition
// ---------------------------------------------------------------------------

const PREPOSITIONS = new Set(
  `ab an auf aus außer außerhalb bei binnen bis diesseits durch entlang gegen gegenüber hinter in
  innerhalb jenseits nach neben oberhalb ohne seit trotz über um unter unterhalb von vor während
  wegen zu zwischen`.split(/\s+/),
);

/** A preposition fused with the article → the preposition. */
const FUSED = new Map(
  Object.entries({
    an: ['am', 'ans'],
    auf: ['aufs'],
    bei: ['beim'],
    durch: ['durchs'],
    hinter: ['hinterm', 'hintern', 'hinters'],
    in: ['im', 'ins'],
    über: ['überm', 'übern', 'übers'],
    um: ['ums'],
    unter: ['unterm', 'untern', 'unters'],
    von: ['vom'],
    vor: ['vorm', 'vors'],
    zu: ['zum', 'zur'],
  }).flatMap(([preposition, forms]) => forms.map((form): [string, string] => [form, preposition])),
);

/**
 * The preposition a gap filling asks, without its article (*an den* and *am* → *an*, *bis zum* →
 * *bis zu*), or undefined when the filling is not a preposition with at most the definite or the
 * indefinite article after it.
 */
export function gapPreposition(filling: string): string | undefined {
  const rest = words(filling.toLowerCase());
  const parts: string[] = [];
  if (rest.length > 1 && rest[0] === 'bis') parts.push(rest.shift()!);
  const head = rest.shift() ?? '';
  const fused = FUSED.get(head);
  if (fused === undefined && !PREPOSITIONS.has(head)) return undefined;
  if (rest.length > (fused === undefined ? 1 : 0)) return undefined;
  if (rest[0] !== undefined && !isArticle(rest[0])) return undefined;
  return [...parts, fused ?? head].join(' ');
}

const isArticle = (word: string) => DEFINITE.has(word) || articleWord(word) === 'ein';

/** The most prepositions a frame may admit, `answer` and `accept` together. */
export const MAX_FRAME_PREPOSITIONS = 3;

/** What is wrong with the fillings of one Präposition frame, one line each. */
export function praepositionProblems(fillings: readonly string[]): string[] {
  const problems: string[] = [];
  const admitted = new Set<string>();
  for (const filling of fillings) {
    const preposition = gapPreposition(filling);
    if (preposition === undefined)
      problems.push(
        `the filling "${filling}" is not a preposition with at most its article (der or ein)`,
      );
    else admitted.add(preposition);
  }
  if (admitted.size > MAX_FRAME_PREPOSITIONS)
    problems.push(
      `the frame admits ${admitted.size} prepositions (${[...admitted].join(', ')}), more than ` +
        `${MAX_FRAME_PREPOSITIONS}; rewrite it until the sentence decides`,
    );
  return problems;
}
