/**
 * Near-synonyms on a typed vocabulary card. The prompt *to send* fits `senden` and `schicken`
 * alike, so a learner who types the other word has not shown that the card is unknown. The card
 * then says that another word is asked for and stays open (`FlashcardSession`): no grade, no miss.
 *
 * Two cards are near when a sense is common to both in one of the languages on the card's front.
 * That is a fact about the glosses, not about the German: `übersetzen` and `überweisen` are both
 * «переводить». The message therefore speaks of the translation and never says that the typed word
 * is right.
 */
import { meaningHalves, type ExplainLang } from './prefs';
import { directionFamily, type CardDef } from './srs';
import { checkCardAnswer } from './typing';

/**
 * What a comma leaves over in the middle of a clause («при условии, что», «той, хто»). Read as
 * senses, these would join words that have nothing in common.
 */
const FRAGMENTS = new Set(['что', 'тем', 'тот', 'та', 'що', 'тим', 'той']);

/** The senses of one gloss: split at commas and semicolons, without brackets, `to ` and case. */
function senses(gloss: string): string[] {
  return gloss
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;]/)
    .map((sense) => sense.toLowerCase().replace(/\s+/g, ' ').trim().replace(/^to /, ''))
    .filter((sense) => sense !== '' && !FRAGMENTS.has(sense));
}

/**
 * Nouns, verbs and the rest are never near each other: *answer* is `die Antwort` and `antworten`,
 * and the prompt tells them apart. A phrase can stand for any of them.
 */
function samePart(a: string, b: string): boolean {
  if (a === b || a === 'phrase' || b === 'phrase') return true;
  const own = ['noun', 'verb'];
  return !own.includes(a) && !own.includes(b);
}

function sharesSense(lang: ExplainLang, a: CardDef, b: CardDef): boolean {
  if (!samePart(a.pos, b.pos)) return false;
  const other = meaningHalves(lang, b);
  // Each language is compared with itself. Under `uk` one card may lack its second half.
  return meaningHalves(lang, a).some((half, i) => {
    const theirs = new Set(senses(other[i] ?? ''));
    return senses(half).some((sense) => theirs.has(sense));
  });
}

/**
 * The vocabulary card whose full correct answer the learner typed instead, when its meaning shares
 * a sense with `card`'s as `lang` shows both. For an answer that is already `wrong` on `card`.
 */
export function nearSynonym(
  given: string,
  card: CardDef,
  cards: readonly CardDef[],
  lang: ExplainLang,
): CardDef | undefined {
  return cards.find(
    (other) =>
      directionFamily(other.dir) === 'vocab' &&
      sharesSense(lang, card, other) &&
      checkCardAnswer(given, other).kind === 'correct' &&
      checkCardAnswer(given, card).kind !== 'correct',
  );
}
