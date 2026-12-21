/**
 * Whether the filling of an Umformung frame adds vocabulary its source sentence does not hold.
 *
 * A transformation changes function words and word order, never the content words: every content
 * word of `answer` and of each `accept` must have a counterpart in `from`, in the same or another
 * inflected form. `umformungNewWords` returns the ones that have none.
 *
 * Two words are counterparts when one of these holds, tried in order:
 *  1. they are the same word, case aside;
 *  2. they are forms of one verb the vocabulary lists (`VerbForms`: headword, er/sie Präsens,
 *     Präteritum, Partizip II), which is what carries a strong verb across its stem change
 *     (*gekommen* → *kam*, *nimmt* → *nehmen*);
 *  3. their crude stems share a prefix of at least four letters and 60 % of the shorter stem
 *     (*verpasse* → *verpassen*, *fährt* → *fahren*, *Kind* → *Kinder*).
 * A separable verb is also tried without its prefix and without the *zu* an infinitive takes
 * inside (*abzuholen* ↔ *abholen*, *aufstehe* ↔ *stehe … auf*).
 *
 * What it cannot see, by construction: a word used in another sense, a function word that changes
 * the meaning (*kein* for *nicht*), and two different words that share a long prefix and are not
 * verbs of the vocabulary. It is a tripwire for a new noun, verb or adjective, never a proof that
 * a frame is a transformation.
 *
 * Pure: the verb forms are passed in, so a test states every form its assertion reads.
 */

/** One verb's forms as the vocabulary writes them; a form may be several words (*gibt zurück*). */
export type VerbForms = readonly string[];

/**
 * Words a transformation may add, drop or swap: articles and determiners, pronouns, the
 * auxiliaries with their Konjunktiv II, the modal verbs, prepositions, negation, *zu*, and the
 * connectors and correlates themselves.
 */
const FUNCTION_WORDS = new Set(
  `der die das den dem des ein eine einen einem einer eines kein keine keinen keinem keiner
  ich du er sie es wir ihr man mich dich sich uns euch mir dir ihm ihn ihnen
  mein meine meinen meinem meiner dein deine deinen deinem deiner sein seine seinen seinem seiner
  unser unsere unseren unserem unserer euer eure euren eurem eurer ihre ihren ihrem ihrer
  dieser diese dieses diesen diesem denen deren dessen was wer wen wem wo
  bin bist ist sind seid war warst waren wart wäre wärst wären wärt gewesen
  habe hast hat haben habt hatte hattest hatten hattet hätte hättest hätten hättet gehabt
  werde wirst wird werden werdet wurde wurden würde würdest würden würdet geworden
  kann kannst können könnt konnte konnten könnte könnten muss musst müssen müsst musste mussten
  müsste müssten will willst wollen wollt wollte wollten soll sollst sollen sollt sollte sollten
  darf darfst dürfen dürft durfte durften dürfte dürften mag möchte möchtest möchten möchtet
  an auf aus bei bis durch für gegen hinter in mit nach neben ohne seit über um unter von vor zu
  zwischen am im ins vom zum zur beim ans aufs
  nicht nichts etwas zu dann da so und oder aber denn weil dass wenn als ob damit obwohl bevor
  nachdem während sodass statt anstatt trotzdem deshalb deswegen`
    .split(/\s+/)
    .filter(Boolean),
);

/** Prefixes a separable verb carries: split off in a main clause, with *zu* inside an infinitive. */
const SEPARABLE_PREFIXES = [
  'zurück',
  'weiter',
  'vorbei',
  'statt',
  'fern',
  'teil',
  'nach',
  'fest',
  'los',
  'weg',
  'her',
  'hin',
  'aus',
  'auf',
  'ein',
  'mit',
  'vor',
  'ab',
  'an',
  'um',
  'zu',
] as const;

const tokens = (text: string) => text.toLowerCase().match(/[a-zäöüß]+/g) ?? [];

/** A crude stem: umlauts folded, a participle's *ge-* and one inflection ending dropped. */
export function crudeStem(word: string): string {
  let w = word
    .toLowerCase()
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss');
  if (w.length >= 6 && w.startsWith('ge') && /(t|en)$/.test(w)) w = w.slice(2);
  for (const ending of ['est', 'et', 'en', 'st', 'e', 'n', 't', 's']) {
    if (w.endsWith(ending) && w.length - ending.length >= 3) return w.slice(0, -ending.length);
  }
  return w;
}

/** The word itself and, for a separable verb, its base without the prefix and the inner *zu*. */
function variants(word: string): string[] {
  const out = [word];
  for (const prefix of SEPARABLE_PREFIXES) {
    if (!word.startsWith(prefix)) continue;
    const rest = word.slice(prefix.length);
    if (rest.length >= 4) out.push(rest);
    if (rest.startsWith('zu') && rest.length >= 6) out.push(rest.slice(2));
  }
  return out;
}

function stemsAgree(a: string, b: string): boolean {
  const [sa, sb] = [crudeStem(a), crudeStem(b)];
  if (sa === sb) return true;
  let shared = 0;
  while (shared < sa.length && shared < sb.length && sa[shared] === sb[shared]) shared += 1;
  return shared >= 4 && shared >= 0.6 * Math.min(sa.length, sb.length);
}

/** Crude stem of a verb form → the verbs (by index) it belongs to. */
export type VerbIndex = ReadonlyMap<string, ReadonlySet<number>>;

/** Index the vocabulary's verbs by the crude stem of every word of every form. */
export function verbIndex(verbs: readonly VerbForms[]): VerbIndex {
  const index = new Map<string, Set<number>>();
  verbs.forEach((forms, i) => {
    for (const form of forms)
      for (const word of tokens(form)) {
        if (FUNCTION_WORDS.has(word)) continue;
        for (const variant of variants(word)) {
          const stem = crudeStem(variant);
          if (!index.has(stem)) index.set(stem, new Set());
          index.get(stem)!.add(i);
        }
      }
  });
  return index;
}

function sameVerb(a: string, b: string, index: VerbIndex): boolean {
  const [va, vb] = [index.get(crudeStem(a)), index.get(crudeStem(b))];
  if (!va || !vb) return false;
  for (const verb of va) if (vb.has(verb)) return true;
  return false;
}

/**
 * The content words of `filling` with no counterpart in `from`, in the order they occur, each
 * once and in lower case.
 */
export function umformungNewWords(filling: string, from: string, index: VerbIndex): string[] {
  const source = tokens(from).flatMap(variants);
  const missing: string[] = [];
  for (const word of tokens(filling)) {
    if (FUNCTION_WORDS.has(word) || missing.includes(word)) continue;
    const found = variants(word).some((mine) =>
      source.some(
        (theirs) => mine === theirs || sameVerb(mine, theirs, index) || stemsAgree(mine, theirs),
      ),
    );
    if (!found) missing.push(word);
  }
  return missing;
}
