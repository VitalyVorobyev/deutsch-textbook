/**
 * How many never-seen cards a learner may be dealt in one day, per card family, across every gated
 * surface together. `newLimit` caps a single queue *build* and `planReview` re-runs on every
 * mount, so without a daily budget a reload of the word-card run simply dealt the next 15 — five
 * reloads, 75 new cards, and a review debt FSRS delivers for months.
 *
 * Each family has its own budget, chosen per profile from its own list (src/lib/prefs.ts:
 * `getDailyNewCards` for words, `getDailyNewPatternCards` for Formen and Muster), and every gated
 * surface that plans a family passes that family's choice to `planReview` as `dailyNewCap`. The
 * two never draw on each other. This module has no imports on purpose: prefs.ts is loaded by the
 * header script of every page, and must not pull queue planning in with it.
 */

/** The word-card budget when nothing valid is stored. */
export const DAILY_NEW_CARDS = 15;

/** The daily word-card budgets a learner can choose from. */
export const DAILY_NEW_CARD_CHOICES = [5, 10, 15, 20, 30, 40] as const;
export type DailyNewCards = (typeof DAILY_NEW_CARD_CHOICES)[number];

/**
 * The pattern-card budget (Formen and Muster together) when nothing valid is stored. A separate
 * budget from `DAILY_NEW_CARDS`, never drawn from it: a Formen card layers a word's forms on a
 * word already in production, so its supply follows vocabulary rather than competing with it.
 * Low by default because one card asks up to three forms; a heuristic, not a measured optimum.
 */
export const PATTERN_DAILY_NEW_CARDS = 5;

/** The daily pattern-card budgets a learner can choose from. */
export const PATTERN_DAILY_NEW_CARD_CHOICES = [5, 10, 15, 20, 30] as const;
export type PatternDailyNewCards = (typeof PATTERN_DAILY_NEW_CARD_CHOICES)[number];

/**
 * A stored choice, read back. Anything that is not one of `choices` — nothing stored, a
 * hand-edited value, a choice a later version dropped — is `fallback`, so a learner who never
 * opened the setting is rationed exactly as before the setting existed.
 */
function storedChoice<N extends number>(stored: unknown, choices: readonly N[], fallback: N): N {
  const n = typeof stored === 'string' && /^\d+$/.test(stored) ? Number(stored) : stored;
  return (choices as readonly unknown[]).includes(n) ? (n as N) : fallback;
}

/** A stored daily word-card choice, read back; the default for anything not on the list. */
export function dailyNewCardsChoice(stored: unknown): DailyNewCards {
  if (stored === RETIRED_WORD_CHOICE || stored === String(RETIRED_WORD_CHOICE))
    return RETIRED_WORD_CHOICE_READS_AS;
  return storedChoice(stored, DAILY_NEW_CARD_CHOICES, DAILY_NEW_CARDS);
}

/**
 * 25 was a word-card choice and is no longer on the list. A learner who chose it asked for more
 * than the default, so the stored value reads as the next choice up rather than dropping them back
 * to 15 without a word.
 */
const RETIRED_WORD_CHOICE = 25;
const RETIRED_WORD_CHOICE_READS_AS: DailyNewCards = 30;

/** A stored daily pattern-card choice, read back; the default for anything not on the list. */
export function patternDailyNewCardsChoice(stored: unknown): PatternDailyNewCards {
  return storedChoice(stored, PATTERN_DAILY_NEW_CARD_CHOICES, PATTERN_DAILY_NEW_CARDS);
}
