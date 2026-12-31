/** Pure matching/diff logic for typed flashcard answers (x-de production direction). */

import { clozeGapHeads, normalizeTranslation } from '@da/grading/cloze';

/** Normalize typed input the same way every other typed answer is normalized:
    punctuation and typography are not graded anywhere, including *inside* a
    phrase card — `Ja, gern!` typed as `Ja gern` is the phrase, not a miss.
    Case survives, so noun capitalization stays part of the answer. */
export function normalizeTyped(s: string): string {
  return normalizeTranslation(s);
}

/** Fold umlaut substitutes into a comparable space: ä↔ae, ö↔oe, ü↔ue, ß↔ss.
    Folding BOTH sides catches mixed inputs ("schoen", "Füsse") without
    falsely rewriting genuine digraphs ("Frauen", "neu"). Case-sensitive. */
export function foldUmlauts(s: string): string {
  return s
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/Ä/g, 'Ae')
    .replace(/Ö/g, 'Oe')
    .replace(/Ü/g, 'Ue')
    .replace(/ß/g, 'ss');
}

/**
 * Characters a German answer may need that a non-German keyboard layout cannot
 * type. Rendered as an insert bar under every typed field (flashcards, Translate,
 * Listen), which is why it lives here rather than being redeclared in each — it
 * was three separate copies of `['ä','ö','ü','ß']` before, free to drift.
 *
 * `é` is here because the learner reported being unable to answer the `Café`
 * card at all: the bar offered no way to type the accent, so the card was
 * ungradeable regardless of what they knew — difficulty from the keyboard, not
 * from the German. Measured before adding it: `Café` is the ONLY accented
 * headword in the A1, A2 *and* B1 Goethe Wortlisten, and no graded answer
 * anywhere in the exercise corpus contains one (the 28 `Café` occurrences are
 * English prose, instructions, or an untyped cloze frame).
 *
 * **Ä/Ö/Ü were missing too**, and that is the more serious half — found not by
 * inspection but by `checkAnswerIsTypeable` in scripts/validate.ts, written to
 * stop the *next* `Café`, which failed on eleven existing cards the moment it
 * ran. German capitalizes its nouns, so `die Ärztin`, `Österreich`, `die Übung`
 * and `die Öffnungszeiten` all need a capital umlaut, the grader is
 * case-sensitive, and the bar offered only the lowercase forms. Every one of
 * those cards was a permanent soft miss — `foldUmlauts` turns `Aerztin` into an
 * `umlaut` verdict, which suggests Again — for any learner without a German
 * keyboard layout. Nobody reported it, because a card that is merely *hard to
 * type* looks like a card you keep getting wrong.
 */
export const GERMAN_INPUT_KEYS = ['ä', 'ö', 'ü', 'ß', 'Ä', 'Ö', 'Ü', 'é'] as const;

const ARTICLES = { m: 'der', f: 'die', n: 'das' } as const;

/** Answer/display form of a headword: nouns get their article prepended
    ("Apfel" + m → "der Apfel"). Vocab headwords are stored bare; the article
    lives in `gender`, so typed recall must require it explicitly. */
export function articledForm(de: string, gender?: 'm' | 'f' | 'n'): string {
  return gender ? `${ARTICLES[gender]} ${de}` : de;
}

/** The fields of a built card (`CardDef`) the two functions below read. */
interface CardAnswerFields {
  de: string;
  deShown?: string;
  gender?: 'm' | 'f' | 'n';
  pos?: string;
  accept?: string[];
}

/** A flashcard's German side as the learner reads and hears it: the shown headword
    (`sich gewöhnen` for the Wortliste key `gewöhnen`, see `@da/schema/headword`) with a
    noun's article. Display and speech only — `checkCardAnswer` grades against `de`. */
export function shownAnswer(card: CardAnswerFields): string {
  return articledForm(card.deShown ?? card.de, card.gender);
}

/** Grade typed input on a flashcard. The target is the raw `de` plus `accept`, never the
    shown form: showing `sich gewöhnen` changes what the card prints, not what it accepts —
    `accept: ["sich gewöhnen"]` already made the full form correct, and the bare key stays
    correct as it always was. */
export function checkCardAnswer(given: string, card: CardAnswerFields): AnswerVerdict {
  return checkTypedAnswer(given, articledForm(card.de, card.gender), card.pos, card.accept);
}

/** "Auch richtig" on a vocabulary card: its accepted words, without the shown answer itself and
    without the key it stands for (a noun without its article, a reflexive verb without `sich`). */
export function alsoCorrect(card: CardAnswerFields): string[] {
  const shown = normalizeTyped(shownAnswer(card));
  return (card.accept ?? []).filter((alt) => {
    const form = normalizeTyped(alt);
    return form !== shown && form !== normalizeTyped(card.de) && `sich ${form}` !== shown;
  });
}

/** Split a noun headword like "der Apfel" into article + noun, or null. */
export function splitArticle(de: string): { article: string; noun: string } | null {
  const m = /^(der|die|das) (.+)$/.exec(de);
  return m ? { article: m[1], noun: m[2] } : null;
}

export type AnswerVerdict =
  | { kind: 'correct' }
  /** Noun matched but the article is missing (givenArticle: null) or wrong. */
  | { kind: 'article'; article: string; noun: string; givenArticle: string | null }
  /** Would match after umlaut-substitute folding (ae/oe/ue/ss). */
  | { kind: 'umlaut' }
  | { kind: 'wrong' };

/**
 * Check a typed answer against the vocab entry's `de` headword.
 * Whitespace-normalized, case-sensitive, trailing . ! ? optional.
 * For nouns (pos === 'noun') the article is part of the answer and required.
 *
 * `accept` carries the entry's other correct forms, and it is checked *before* the
 * article logic — otherwise a learner who writes `der Deutsche` for an adjectival
 * noun whose shown answer is `die Deutsche` is told their article is wrong when it
 * is not, and a learner who writes the full `sich ärgern` for the headword `ärgern`
 * is simply marked wrong for knowing more German than the card asked for.
 */
export function checkTypedAnswer(
  given: string,
  expectedDe: string,
  pos?: string,
  accept: string[] = [],
): AnswerVerdict {
  const input = normalizeTyped(given);
  const target = normalizeTyped(expectedDe);
  if (input === target) return { kind: 'correct' };
  if (input === '') return { kind: 'wrong' };

  for (const alt of accept) {
    const a = normalizeTyped(alt);
    if (input === a) return { kind: 'correct' };
    if (foldUmlauts(input) === foldUmlauts(a)) return { kind: 'umlaut' };
  }

  const split = pos === 'noun' ? splitArticle(target) : null;
  if (split) {
    const { article, noun } = split;
    const m = /^(der|die|das)\s+(.+)$/i.exec(input);
    if (m) {
      const givenArticle = m[1].toLowerCase();
      const rest = m[2];
      if (foldUmlauts(rest) === foldUmlauts(noun)) {
        if (givenArticle !== article) return { kind: 'article', article, noun, givenArticle };
        // right article: either umlaut substitutes in the noun, or casing — let the diff show casing
        if (rest !== noun) return { kind: 'umlaut' };
        return { kind: 'wrong' };
      }
    } else if (foldUmlauts(input) === foldUmlauts(noun)) {
      return { kind: 'article', article, noun, givenArticle: null };
    }
  }

  if (foldUmlauts(input) === foldUmlauts(target)) return { kind: 'umlaut' };
  return { kind: 'wrong' };
}

// ---------------------------------------------------------------------------
// Diff: highlight the parts of the expected answer the learner got wrong
// ---------------------------------------------------------------------------

export interface DiffSeg {
  text: string;
  /** true = this part of the expected answer was missing/different in the input */
  miss: boolean;
}

/** Lowercase without ever changing the string's length, so the diff below can index
    the folded and the original string interchangeably. (`'İ'.toLowerCase()` is two
    code units; nothing else a learner types here is.) */
function foldCase(s: string): string {
  return s.replace(/\p{Lu}/gu, (c) => {
    const lower = c.toLowerCase();
    return lower.length === c.length ? lower : c;
  });
}

/**
 * Character-level LCS diff, rendered over the EXPECTED string: segments not
 * matched by the given input are flagged `miss`. Adjacent runs are merged.
 *
 * **The alignment is case-insensitive unless casing is the only thing wrong**, and
 * that distinction is the whole point. The grader is case-sensitive on purpose
 * (`normalizeTyped`), but a case-sensitive *alignment* fragments compounds at the
 * seam and then highlights something that is not a morpheme: `das Angebot` typed
 * for `das Sonderangebot` matched only `ngebot`, because the learner's capital `A`
 * cannot match the compound's medial lowercase `a`, and the card told them the
 * missing piece was `Sondera`. It is `Sonder`. Every compound whose second element
 * is a word the learner already knows hits this, which is most of them.
 *
 * When the two strings differ *only* by case the case-sensitive alignment is
 * exactly right — it pinpoints the letters that need the other case — so that path
 * is kept. It is the one thing a folded diff cannot show, because it would report
 * a perfect match.
 */
export function diffExpected(expected: string, given: string): DiffSeg[] {
  const n = expected.length;
  const m = given.length;
  if (n === 0) return [];
  if (m === 0) return [{ text: expected, miss: true }];
  if (n * m > 40000) return [{ text: expected, miss: false }];

  const caseOnly = foldCase(expected) === foldCase(given);
  const e = caseOnly ? expected : foldCase(expected);
  const g = caseOnly ? given : foldCase(given);

  // dp[i][j] = LCS length of e[i..] vs g[j..]
  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = e[i] === g[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const miss: boolean[] = Array.from({ length: n }, () => true);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (e[i] === g[j]) {
      miss[i] = false;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }

  const segs: DiffSeg[] = [];
  for (let k = 0; k < n; k++) {
    const last = segs[segs.length - 1];
    if (last && last.miss === miss[k]) last.text += expected[k];
    else segs.push({ text: expected[k], miss: miss[k] });
  }
  return segs;
}

// ---------------------------------------------------------------------------
// Formen cards: several typed parts, one verdict per part
// ---------------------------------------------------------------------------

/** What `checkFormen` reads of a part: the target and its other correct answers. */
interface FormenPartFields {
  key: string;
  answer: string;
  accept?: string[];
}

export interface FormenVerdict {
  /** every part correct */
  pass: boolean;
  /** one verdict per part, in the card's order — the UI marks the part that failed */
  parts: AnswerVerdict[];
}

/**
 * Grade a Formen card. Each part is checked by `checkTypedAnswer`, so normalisation, case and
 * umlaut handling are exactly a production card's: `Buecher` is an `umlaut` miss, not a pass.
 * A plural is graded as a noun, so its article is required and a wrong one is named. The card
 * passes only when every part is correct; there is no partial credit, because FSRS takes one
 * grade per card.
 */
export function checkFormen(
  given: readonly string[],
  parts: readonly FormenPartFields[],
): FormenVerdict {
  const verdicts = parts.map((part, i) =>
    checkTypedAnswer(
      given[i] ?? '',
      part.answer,
      part.key === 'plural' ? 'noun' : undefined,
      part.accept,
    ),
  );
  return { pass: verdicts.every((v) => v.kind === 'correct'), parts: verdicts };
}

/**
 * One verdict for the whole card, as the retry rule reads it (`recordMiss`, src/lib/requeue.ts):
 * correct when all parts are, a near miss (the first part's `article`/`umlaut`) when every
 * failed part was nearly right, and `wrong` otherwise.
 */
export function formenSummary(verdict: FormenVerdict): AnswerVerdict {
  if (verdict.pass) return { kind: 'correct' };
  const failed = verdict.parts.filter((v) => v.kind !== 'correct');
  return failed.every((v) => v.kind === 'article' || v.kind === 'umlaut')
    ? failed[0]!
    : { kind: 'wrong' };
}

// ---------------------------------------------------------------------------
// Muster cards: one gap in a sentence frame
// ---------------------------------------------------------------------------

/** What `checkMuster` reads of a frame (`MusterFrame`, src/lib/srs.ts). */
interface MusterFrameFields {
  de: string;
  answer: string;
  accept?: string[];
}

/**
 * Whether a frame's gap opens a sentence, by the cloze grader's own rule (`clozeGapHeads`,
 * @da/grading/cloze): at the frame's start, or after `.`, `!`, `?`, `…` or a colon, a quote or
 * dialogue dash between. There the frame, not the pattern, dictates the filling's capital.
 */
export function gapOpensSentence(frame: string): boolean {
  return clozeGapHeads(frame.replace('___', '{{gap}}'))[0] ?? false;
}

/** The first letter in lower case, nothing else touched. */
function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

// A Rektion gap grades the pattern — the preposition and the case it governs — never which
// determiner the author had in mind. A Russian or Ukrainian meaning line has no articles, so it
// cannot select `den` over `einen` or `deinen`, and rejecting either would reject correct German.

/** A determiner's ending class: the case-and-gender ending it shares with its twins. */
type EndingClass = 'n' | 'm' | 'r' | 'e' | 's';

const DEFINITE: Record<EndingClass, string> = { n: 'den', m: 'dem', r: 'der', e: 'die', s: 'das' };
const EIN_ENDING: Record<EndingClass, string> = { n: 'en', m: 'em', r: 'er', e: 'e', s: '' };
const DER_ENDING: Record<EndingClass, string> = { n: 'en', m: 'em', r: 'er', e: 'e', s: 'es' };
/** The ein-words (articles without an ending in the masculine nominative and neuter). */
const EIN_STEMS = ['ein', 'kein', 'mein', 'dein', 'sein', 'ihr', 'Ihr', 'unser'] as const;
/** The der-words beyond the article itself. */
const DER_STEMS = ['dies', 'jed'] as const;

/** Every determiner of one ending class: the article, the ein-words, the der-words. */
function classMembers(cls: EndingClass): string[] {
  return [
    DEFINITE[cls],
    ...EIN_STEMS.map((stem) => stem + EIN_ENDING[cls]),
    cls === 's' ? 'euer' : `eur${EIN_ENDING[cls]}`,
    ...DER_STEMS.map((stem) => stem + DER_ENDING[cls]),
  ];
}

/**
 * Determiner → its class. `ihr`/`Ihr` without an ending are members but never trigger twins: after
 * a preposition `ihr` is as likely the pronoun (`mit ihr`), and a pronoun answer has no twins.
 */
const DETERMINER_CLASS = new Map<string, EndingClass>(
  (['n', 'm', 'r', 'e', 's'] as const).flatMap((cls) =>
    classMembers(cls)
      .filter((word) => word !== 'ihr' && word !== 'Ihr')
      .map((word): [string, EndingClass] => [word, cls]),
  ),
);

/** A preposition fused with the article, and its unfused form. */
const FUSED: Record<string, string> = {
  am: 'an dem',
  im: 'in dem',
  vom: 'von dem',
  zum: 'zu dem',
  zur: 'zu der',
  beim: 'bei dem',
  ans: 'an das',
  aufs: 'auf das',
  ins: 'in das',
  fürs: 'für das',
  ums: 'um das',
  übers: 'über das',
};

/**
 * The fillings a Rektion gap also accepts beside an authored one: the same filling with its final
 * determiner swapped for every determiner of the same ending class (`auf den` → `auf einen`,
 * `auf deinen`, `auf diesen` …; `an der` → `an einer` …; `auf mein` → `auf das` …), and for a
 * fused preposition its unfused form with those twins (`vom` → `von dem`, `von einem` …). A
 * different ending is a different case and stays wrong (`auf dem` is no twin of `auf den`); a
 * filling ending in a pronoun (`auf mich`) has none. The reverse fusion is not derived: whether
 * `an dem` may be `am` depends on the frame, so an author lists it. Plural `die` over-accepts
 * `eine`, and a dative plural `den` `einen`, which no learner types for a plural noun.
 */
export function rektionTwins(filling: string): string[] {
  const tokens = filling.trim().split(/\s+/);
  const last = tokens.at(-1) ?? '';
  const unfused = FUSED[last.toLowerCase()];
  if (unfused) {
    const opened = [...tokens.slice(0, -1), unfused].join(' ');
    return [opened, ...rektionTwins(opened)].filter((twin) => twin !== filling);
  }
  const cls = DETERMINER_CLASS.get(last);
  if (!cls) return [];
  const head = tokens.slice(0, -1);
  return classMembers(cls)
    .filter((word) => word !== last)
    .map((word) => [...head, word].join(' '));
}

export interface MusterVerdict {
  verdict: AnswerVerdict;
  /** what the answer side prints in the sentence: always the authored `answer` */
  filling: string;
  /**
   * "Auch richtig": the learner's own filling when it was correct but is not `answer` (an
   * `accept` or a Rektion twin), then the authored `accept` list.
   */
  alternates: string[];
}

/**
 * Grade a Muster card's gap. `checkTypedAnswer` decides, so normalisation and the umlaut near
 * miss are exactly a production card's, and case counts: `ueber` is an `umlaut` miss, and a
 * noun inside the filling must keep its capital (`zur kenntnis` is wrong).
 *
 * Two rules of its own:
 *  - when the gap opens a sentence, the first letter's case is the frame's, not the pattern's,
 *    so it is not graded — `meiner Meinung nach` typed into `___ ist das falsch.` passes,
 *    `Meiner meinung nach` does not. Nowhere else is case relaxed;
 *  - a `rektion` gap also accepts the determiner twins of each authored filling
 *    (`rektionTwins`). Every other kind matches `answer` and `accept` alone: an Umformung gap is a
 *    clause, and its word order is graded as typed; in a Deklination or Präposition gap the
 *    article is part of what the card asks.
 *
 * There is no headword article logic: a filling is not a noun headword.
 */
export function checkMuster(given: string, frame: MusterFrameFields, kind?: string): MusterVerdict {
  const fold = gapOpensSentence(frame.de)
    ? (s: string) => lowerFirst(normalizeTyped(s))
    : (s: string) => s;
  const authored = [frame.answer, ...(frame.accept ?? [])];
  const twins = kind === 'rektion' ? authored.flatMap(rektionTwins) : [];
  const accepted = [...new Set([...(frame.accept ?? []), ...twins])].filter(
    (alt) => alt !== frame.answer,
  );
  const verdict = checkTypedAnswer(fold(given), fold(frame.answer), undefined, accepted.map(fold));
  const key = (s: string) => normalizeTyped(fold(s));
  const typedAuthored = authored.some((filling) => key(filling) === key(given));
  const learner = verdict.kind === 'correct' && !typedAuthored ? [normalizeTyped(given)] : [];
  return { verdict, filling: frame.answer, alternates: [...learner, ...(frame.accept ?? [])] };
}
