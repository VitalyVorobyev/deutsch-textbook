/**
 * Two kinds of cloze gap must be cued: a whole phrase, and a lexical verb.
 *
 * A one- or two-word gap is usually a grammar decision the sentence frames: an article, an
 * ending, a preposition, an auxiliary. Two kinds of gap are not:
 *
 * - **a phrase** — a gap of three or more words, *zwischen dem ersten und dem dritten Mai*, *Mit
 *   dem Kursbeginn*. When nothing on screen names its content words the learner is asked for the
 *   sentence the author had in mind, not for its grammar.
 * - **a lexical verb** — `Ich {{habe}} am Samstag lange {{gearbeitet}}.` asks for the Satzklammer,
 *   but *gespielt*, *geschlafen* and *gelesen* close that bracket just as well, and the one the
 *   author meant is graded as a `perfekt-satzklammer` failure. Auxiliaries and modals (`habe`,
 *   `muss`) are not lexical: the sentence frames them, and they need no cue.
 *
 * A gap is cued by what the learner sees before answering. The cloze schema has three surfaces
 * besides the sentence itself (`Cloze.tsx` renders the instruction above the sentence and the
 * translation under it; there is no word bank or hint field):
 *
 * - **bracket** — a `( … )` in `text`, outside the gaps, that names a content word of the gap
 *   (the conventions: `… {{über drei Tage}} gedauert. (über + drei Tage)`,
 *   `Der Zug {{fährt}} um acht Uhr {{ab}}. (abfahren)`);
 * - **instruction** — an `instruction` half that names a content word of the gap, the way a
 *   probe lists its three Angaben;
 * - **translation** — any `translation`: it gives the sentence's meaning, so the phrase or verb
 *   is named in the learner's language. Its words cannot be compared with the German, so its
 *   presence is the cue.
 *
 * A bracket or instruction names a gap when one of its words and one of the gap's words share
 * their first four letters, umlauts folded — so a base form in the cue matches the inflected
 * form in the answer (*meine Meinung* → *meiner Meinung*, *der Park* → *den Park*, *Haus* →
 * *Häusern*) while a bracket that cues a different gap (`(abfahren)`) does not count for this one.
 * A verb gap is also named by its infinitive, so `(aufräumen)` names `{{räume}}`.
 *
 * A verb gap has a fourth cue, **text**: a form of the same verb printed in the sentence outside
 * the gaps — `machen → {{gemacht}}`, or a transformation item whose source sentence is shown.
 * Unlike the bracket's four letters this one compares verbs, so the noun *Arbeit* in the sentence
 * does not name `{{gearbeitet}}`.
 *
 * **Which gaps are lexical verbs** is decided against a {@link VerbLexicon} the caller builds from
 * the vocabulary decks (`verbLexicon`): every verb's infinitive, Partizip II and third-person
 * present, minus the auxiliaries and modals. A gap word is a verb when it is
 *
 * - one of those forms, a zu-infinitive (*auszufüllen*), or a separable verb joined at the end of a
 *   clause (*abfährt*);
 * - a present or weak-past form — a known stem plus a conjugation ending (`räume` → *räum-*,
 *   `räumte`); a separable verb's stem counts only when its prefix follows in the item
 *   (`{{räume}} … {{auf}}` is *aufräumen*);
 * - a strong or mixed Präteritum (`ging`, `vergaß`, `dachte`), from {@link PRAETERITUM}, the one
 *   paradigm the vocabulary does not record;
 * - a participle used as an adjective (`das {{gestohlene}} Fahrrad`, `{{spielende}} Kinder`).
 *
 * A capitalised word inside a sentence is a noun (*die Arbeit*, *beim Kochen*) and never a verb.
 *
 * Pure — no filesystem — so the validator and its test share it.
 */
import { parseCloze } from '@da/grading/cloze';

/** The first alternative of a gap at or above this many words is a phrase and must be cued. */
export const PHRASE_GAP_WORDS = 3;

/** Letters two words must share from the start for a cue word to name a gap word. */
const SHARED_PREFIX = 4;

export type ClozeCue = 'bracket' | 'instruction' | 'translation' | 'text';

type Halves = Partial<Record<string, string>>;

/** The fields of a cloze item that decide whether its gaps are cued. */
export interface ClozeCueItem {
  text: string;
  instruction?: Halves;
  translation?: Halves;
}

export interface PhraseGap {
  /** every accepted answer of the gap, the first being the one counted */
  answers: string[];
  /** the surfaces that name it; empty means uncued */
  cues: ClozeCue[];
}

export interface VerbGap extends PhraseGap {
  /** the infinitives the gap's first answer is a form of */
  lemmas: string[];
}

const fold = (word: string) =>
  word.toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss');

const words = (s: string) => (s.match(/\p{L}+/gu) ?? []).map(fold);

/** True when some word of `cue` and some word of the gap share their first four letters. */
function names(cue: string, answers: readonly string[]): boolean {
  const stems = new Set(
    words(cue)
      .filter((w) => w.length >= SHARED_PREFIX)
      .map((w) => w.slice(0, SHARED_PREFIX)),
  );
  return answers.some((answer) =>
    words(answer).some((w) => w.length >= SHARED_PREFIX && stems.has(w.slice(0, SHARED_PREFIX))),
  );
}

const nonEmpty = (halves: Halves | undefined) =>
  Object.values(halves ?? {}).filter((v): v is string => typeof v === 'string' && v.length > 0);

/** The bracket, instruction and translation cues that name `naming`. */
function cuesFor(item: ClozeCueItem, naming: readonly string[]): ClozeCue[] {
  const outside = item.text.replace(/\{\{[^{}]+\}\}/g, ' ');
  const cues: ClozeCue[] = [];
  if (names((outside.match(/\([^()]*\)/g) ?? []).join(' '), naming)) cues.push('bracket');
  if (names(nonEmpty(item.instruction).join(' '), naming)) cues.push('instruction');
  if (nonEmpty(item.translation).length > 0) cues.push('translation');
  return cues;
}

/** Every phrase gap of a cloze item, with the surfaces that cue it. */
export function phraseGaps(item: ClozeCueItem): PhraseGap[] {
  return parseCloze(item.text)
    .flatMap((part) => (part.type === 'gap' ? [part.answers] : []))
    .filter((answers) => (answers[0] ?? '').trim().split(/\s+/).length >= PHRASE_GAP_WORDS)
    .map((answers) => ({ answers, cues: cuesFor(item, answers) }));
}

// ---------------------------------------------------------------------------------------------
// Lexical verbs
// ---------------------------------------------------------------------------------------------

/** The verb fields of a vocabulary entry (`pos: verb`) the lexicon is built from. */
export interface VerbEntry {
  /** the infinitive, optionally `sich …` */
  de: string;
  partizip2?: string;
  /** `fährt`, or split for a separable verb: `fährt ab`, `erkundigt sich` */
  praesens_3sg?: string;
}

/**
 * Not lexical verbs: the tense auxiliaries and the modals. A gap of `habe`, `ist` or `muss` is the
 * grammar decision the sentence frames — the participle or infinitive it governs is the lexical
 * choice, and that is the gap that needs naming. Every form is listed, so that no stem rule can
 * reach one: *könn-*, *hab-*, *werd-* would otherwise conjugate into lexical verbs.
 *
 * *lassen* is deliberately absent. Through B1 it is first a full verb with its own meaning (*Ich
 * lasse den Schlüssel zu Hause*), and a gap asking for it is a choice among *lassen*, *vergessen*
 * and *liegen lassen* that the sentence does not make for the learner.
 */
const NON_LEXICAL = new Set(
  `sein bin bist ist sind seid war warst waren wart wäre wärst wären wärt gewesen sei seist seien
   haben hab habe hast hat habt hatte hattest hatten hattet hätte hättest hätten hättet gehabt
   werden werde wirst wird werdet wurde wurdest wurden wurdet würde würdest würden würdet geworden worden
   können kann kannst könnt konnte konntest konnten konntet könnte könntest könnten könntet gekonnt
   müssen muss musst müsst musste musstest mussten musstet müsste müsstest müssten müsstet gemusst
   dürfen darf darfst dürft durfte durftest durften durftet dürfte dürftest dürften dürftet gedurft
   sollen soll sollst sollt sollte solltest sollten solltet gesollt
   wollen will willst wollt wollte wolltest wollten wolltet gewollt
   mögen mag magst mögt mochte mochtest mochten mochtet möchte möchtest möchten möchtet gemocht`
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * Strong and mixed Präteritum, `infinitive:1st/3rd person singular` — the one paradigm the
 * vocabulary does not record and no stem rule can reach. A prefixed verb finds its base here
 * (*bekommen* → *bekam*, *ankommen* → *kam … an*), so only base verbs are listed, plus the few
 * whose base is not a verb (*beginnen*, *vergessen*).
 */
const PRAETERITUM = new Map(
  `beginnen:begann beißen:biss betrügen:betrog biegen:bog bieten:bot binden:band bitten:bat
   blasen:blies bleiben:blieb braten:briet brechen:brach brennen:brannte bringen:brachte
   denken:dachte empfehlen:empfahl erschrecken:erschrak essen:aß fahren:fuhr fallen:fiel
   fangen:fing finden:fand fliegen:flog fliehen:floh fließen:floss frieren:fror geben:gab gehen:ging
   gelingen:gelang gelten:galt genießen:genoss geschehen:geschah gewinnen:gewann gießen:goss
   gleichen:glich graben:grub greifen:griff halten:hielt hängen:hing heben:hob heißen:hieß
   helfen:half kennen:kannte klingen:klang kommen:kam laden:lud lassen:ließ laufen:lief leiden:litt
   leihen:lieh lesen:las liegen:lag lügen:log messen:maß nehmen:nahm nennen:nannte pfeifen:pfiff
   raten:riet reißen:riss reiten:ritt rennen:rannte riechen:roch rufen:rief scheiden:schied
   scheinen:schien schieben:schob schießen:schoss schlafen:schlief schlagen:schlug
   schließen:schloss schneiden:schnitt schreiben:schrieb schreien:schrie schweigen:schwieg
   schwimmen:schwamm schwinden:schwand sehen:sah singen:sang sinken:sank sitzen:saß
   sprechen:sprach springen:sprang stechen:stach stehen:stand stehlen:stahl steigen:stieg
   sterben:starb stoßen:stieß streichen:strich streiten:stritt tragen:trug treffen:traf
   treiben:trieb treten:trat trinken:trank tun:tat verderben:verdarb vergessen:vergaß
   verlieren:verlor verzeihen:verzieh wachsen:wuchs waschen:wusch weisen:wies wenden:wandte
   werben:warb werfen:warf wiegen:wog wissen:wusste ziehen:zog zwingen:zwang`
    .split(/\s+/)
    .filter(Boolean)
    .map((pair) => pair.split(':') as [string, string]),
);

/** Present and weak-past endings a stem may carry: *räum-e*, *räum-st*, *arbeit-et*, *räum-te*. */
const ENDINGS = [
  '',
  'e',
  'st',
  't',
  'n',
  'en',
  'et',
  'est',
  'te',
  'test',
  'ten',
  'tet',
  'ete',
  'eten',
];

/** Endings a participle takes as an attributive adjective: *das gestohlene Fahrrad*. */
const ADJECTIVE_ENDINGS = ['e', 'en', 'er', 'es', 'em'];

/** A stem shorter than this conjugates into too many unrelated words to be trusted. */
const MIN_STEM = 3;

export interface VerbLexicon {
  /** a full form (infinitive, Partizip II, unsplit present, zu-infinitive) → its infinitives */
  forms: Map<string, Set<string>>;
  /** a stem → its infinitives, each with the separable prefix that must follow it ('' for none) */
  stems: Map<string, { lemma: string; prefix: string }[]>;
}

/** The lexical verbs of the vocabulary, minus the auxiliaries and modals. Pure. */
export function verbLexicon(entries: readonly VerbEntry[]): VerbLexicon {
  const forms = new Map<string, Set<string>>();
  const stems = new Map<string, { lemma: string; prefix: string }[]>();
  const addForm = (form: string, lemma: string) => {
    if (NON_LEXICAL.has(form)) return;
    forms.set(form, (forms.get(form) ?? new Set()).add(lemma));
  };
  const addStem = (stem: string, lemma: string, prefix: string) => {
    if (stem.length < MIN_STEM) return;
    const known = stems.get(stem) ?? [];
    if (!known.some((s) => s.lemma === lemma && s.prefix === prefix)) known.push({ lemma, prefix });
    stems.set(stem, known);
  };
  // a separable stem stands alone in a main clause and joins its prefix at the end of a clause
  const addSplitStem = (stem: string, lemma: string, prefix: string) => {
    addStem(stem, lemma, prefix);
    if (prefix) addStem(prefix + stem, lemma, '');
  };
  for (const entry of entries) {
    const lemma = entry.de.replace(/^sich\s+/, '').trim();
    if (/\s/.test(lemma) || NON_LEXICAL.has(lemma)) continue;
    addForm(lemma, lemma);
    const participle = entry.partizip2?.replace(/^sich\s+/, '').trim();
    if (participle && !/\s/.test(participle)) addForm(participle, lemma);
    const [finite, ...rest] = (entry.praesens_3sg ?? '')
      .split(/\s+/)
      .filter((w) => w && w !== 'sich');
    const prefix = rest.join('');
    const base = prefix && lemma.startsWith(prefix) ? lemma.slice(prefix.length) : lemma;
    if (finite) {
      addForm(prefix + finite, lemma);
      // the 3rd person carries the vowel change the infinitive hides: fähr-t, lies-t, nimm-t
      addSplitStem(finite.replace(/e?t$/, ''), lemma, prefix);
    }
    if (prefix && base !== lemma) addForm(`${prefix}zu${base}`, lemma);
    addSplitStem(base.replace(/e?n$/, ''), lemma, prefix);
    const strong = [...PRAETERITUM.keys()]
      .filter((key) => base.endsWith(key))
      .sort((a, b) => b.length - a.length)[0];
    if (strong) {
      const past = PRAETERITUM.get(strong)!;
      // a mixed verb takes the weak endings on its changed stem: dach-te, wuss-ten
      const stem = base.slice(0, base.length - strong.length) + past.replace(/te$/, '');
      addSplitStem(stem, lemma, prefix);
    }
  }
  return { forms, stems };
}

/** The infinitives one word is a form of; empty when it is not a lexical verb. */
function lemmasOf(word: string, following: ReadonlySet<string>, lexicon: VerbLexicon): string[] {
  if (NON_LEXICAL.has(word)) return [];
  const lemmas = new Set(lexicon.forms.get(word) ?? []);
  for (const ending of ENDINGS) {
    if (!word.endsWith(ending)) continue;
    for (const { lemma, prefix } of lexicon.stems.get(word.slice(0, word.length - ending.length)) ??
      [])
      if (!prefix || following.has(prefix)) lemmas.add(lemma);
  }
  // a participle as an adjective: gestohlen-e (Partizip II), spielen-d-e (Partizip I)
  for (const ending of ADJECTIVE_ENDINGS) {
    if (!word.endsWith(ending)) continue;
    const bare = word.slice(0, word.length - ending.length);
    const participle = lexicon.forms.get(bare) ?? lexicon.forms.get(bare.replace(/d$/, ''));
    for (const lemma of participle ?? []) lemmas.add(lemma);
  }
  return [...lemmas];
}

/** True when the text before a word ends a sentence, so a capital there proves nothing. */
const sentenceHead = (before: string) => /(^|[.!?:;–—-]|["„“»«])\s*$/.test(before);

/** A word of the item, in reading order, and whether a learner fills it in. */
interface Word {
  word: string;
  gap: number | undefined;
  /** a capital inside a sentence: a noun (*die Arbeit*, *beim Kochen*), never a verb */
  noun: boolean;
}

function itemWords(text: string): Word[] {
  const out: Word[] = [];
  let before = '';
  let gap = 0;
  for (const part of parseCloze(text)) {
    const value = part.type === 'text' ? part.value : (part.answers[0] ?? '');
    for (const m of value.matchAll(/\p{L}+/gu)) {
      const head = sentenceHead(before + value.slice(0, m.index));
      out.push({
        word: m[0],
        gap: part.type === 'gap' ? gap : undefined,
        noun: /^\p{Lu}/u.test(m[0]) && !head,
      });
    }
    before += value;
    if (part.type === 'gap') gap++;
  }
  return out;
}

/** Every lexical-verb gap of a cloze item, with the infinitives it asks for and its cues. */
export function verbGaps(item: ClozeCueItem, lexicon: VerbLexicon): VerbGap[] {
  const all = itemWords(item.text);
  const lemmasAt = (i: number) => {
    const w = all[i]!;
    if (w.noun) return [];
    const following = new Set(all.slice(i + 1).map((x) => x.word.toLowerCase()));
    return lemmasOf(w.word.toLowerCase(), following, lexicon);
  };
  // the verbs printed outside the gaps, brackets included
  const printed = new Set(all.flatMap((w, i) => (w.gap === undefined ? lemmasAt(i) : [])));
  const gaps = parseCloze(item.text).flatMap((part) => (part.type === 'gap' ? [part.answers] : []));
  return gaps.flatMap((answers, gap) => {
    const lemmas = [...new Set(all.flatMap((w, i) => (w.gap === gap ? lemmasAt(i) : [])))];
    if (lemmas.length === 0) return [];
    const cues = cuesFor(item, [...answers, ...lemmas]);
    if (lemmas.some((lemma) => printed.has(lemma))) cues.push('text');
    return [{ answers, lemmas, cues }];
  });
}

/**
 * One message per uncued phrase gap, and — given the lexicon — per uncued lexical-verb gap;
 * empty when every such gap is cued.
 */
export function clozeCueProblems(item: ClozeCueItem, lexicon?: VerbLexicon): string[] {
  const phrases = phraseGaps(item)
    .filter((gap) => gap.cues.length === 0)
    .map(
      (gap) =>
        `cloze gap {{${gap.answers.join('|')}}} asks for a ${gap.answers[0]!.split(/\s+/).length}-word ` +
        'phrase that nothing on screen names — name the base words in brackets after the ' +
        'sentence (`… {{über drei Tage}} gedauert. (über + drei Tage)`), or give the item a translation',
    );
  const verbs = lexicon
    ? verbGaps(item, lexicon)
        .filter((gap) => gap.cues.length === 0)
        .map(
          (gap) =>
            `cloze gap {{${gap.answers.join('|')}}} asks for the lexical verb ${gap.lemmas.join('/')}, ` +
            'which nothing on screen names — name the infinitive in brackets after the sentence ' +
            '(`Der Zug {{fährt}} um acht Uhr {{ab}}. (abfahren)`) or in the instruction, or give ' +
            'the item a translation',
        )
    : [];
  return [...phrases, ...verbs];
}
