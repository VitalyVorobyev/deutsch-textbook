/** Client-side preferences persisted in localStorage and mirrored as <html> attributes. */

import {
  DAILY_NEW_CARDS,
  PATTERN_DAILY_NEW_CARDS,
  dailyNewCardsChoice,
  patternDailyNewCardsChoice,
  type DailyNewCards,
  type PatternDailyNewCards,
} from './daily-new-cards';
import { getActiveProfileId } from './profile';
import type { CardFamily } from './srs';
import type { UiLang } from './strings';

/**
 * Content explanation languages (the other axis from UiLang chrome — see
 * docs/adrs/0005-explanation-languages.md). `en` and `ru` are fully authored; `uk` and `de` are
 * optional per field and fall back to `en` at render time (see pick()).
 * Mirrors the UI_LANGS/isUiLang pattern in src/lib/strings.ts.
 */
export const EXPLAIN_LANGS = ['en', 'ru', 'uk', 'de'] as const;
export type ExplainLang = (typeof EXPLAIN_LANGS)[number];

export function isExplainLang(v: unknown): v is ExplainLang {
  return (EXPLAIN_LANGS as readonly unknown[]).includes(v);
}
export type Theme = 'light' | 'dark';
/** Legacy device-level explanation-language key. Reads and writes are
    profile-scoped now (`da:lang:<profileId>`); this key survives as the
    device default a new profile inherits on its first read. */
export const LANG_KEY = 'da:lang';
export const THEME_KEY = 'da:theme';
/**
 * localStorage key that once held a flashcard input mode. Cards have no mode — `cardPresentation`
 * (src/lib/card-presentation.ts) decides each card's form — so a stored value means nothing: it is
 * removed when a card session mounts, never read.
 */
export const RETIRED_CARD_INPUT_KEY = 'da:cardinput';
export const ASSIST_KEY = 'da:assist';
export const ASSIST_MODEL_KEY = 'da:assist:model';

export function langKeyFor(profileId: string): string {
  return `${LANG_KEY}:${profileId}`;
}

/**
 * Stored explanation language for a profile, migrating the legacy
 * device-level key forward on the profile's first read. The legacy `da:lang`
 * is deliberately left in place: it is the device default a *second* profile
 * inherits, so one learner's later choice must never overwrite the device's
 * history (setExplainLang writes only the profile key).
 * Mirrored by the pre-paint inline script in src/layouts/Base.astro — keep
 * the two in sync.
 */
export function resolveExplainLang(profileId: string): ExplainLang | null {
  const own = localStorage.getItem(langKeyFor(profileId));
  if (isExplainLang(own)) return own;
  // The legacy device key predates uk/de and is never written anymore, so it
  // deliberately stays en/ru-only: a wider value there could only be
  // hand-edited storage, and copying it forward would launder it into a
  // profile choice the learner never made.
  const legacy = localStorage.getItem(LANG_KEY);
  if (legacy === 'en' || legacy === 'ru') {
    localStorage.setItem(langKeyFor(profileId), legacy);
    return legacy;
  }
  return null;
}

/** The chrome language is pinned to German (owner decision: one
    Lernsprache selector; German chrome is deliberate immersion — nav labels
    are high-frequency sight vocabulary). The strings table keeps its four
    languages as dormant data so this stays a one-line reversal; stored legacy
    `da:uilang:<profileId>` keys are ignored and never written. */
export function resolveUiLang(_profileId: string): UiLang {
  return 'de';
}

export function getExplainLang(): ExplainLang {
  if (typeof document === 'undefined') return 'en';
  const v = document.documentElement.dataset.explainLang;
  return isExplainLang(v) ? v : 'en';
}

export function setExplainLang(lang: ExplainLang): void {
  document.documentElement.dataset.explainLang = lang;
  localStorage.setItem(langKeyFor(getActiveProfileId()), lang);
  window.dispatchEvent(new CustomEvent('da:langchange', { detail: lang }));
}

/** Pinned to 'de' — see resolveUiLang above. */
export function getUiLang(): UiLang {
  return 'de';
}

/** Per-profile daily new-card budget: `da:newcards:<profileId>`. Profile-scoped and
    device-local, like the learning language and the Leben-in-Deutschland allowance
    (`da:lid-new-per-day:<profileId>`): a choice about one learner's workload. */
export const NEW_CARDS_KEY = 'da:newcards';

export function newCardsKeyFor(profileId: string): string {
  return `${NEW_CARDS_KEY}:${profileId}`;
}

/** The active profile's daily new-card budget; the default when nothing valid is stored. */
export function getDailyNewCards(): DailyNewCards {
  if (typeof localStorage === 'undefined') return DAILY_NEW_CARDS;
  try {
    return dailyNewCardsChoice(localStorage.getItem(newCardsKeyFor(getActiveProfileId())));
  } catch {
    return DAILY_NEW_CARDS;
  }
}

export function setDailyNewCards(n: DailyNewCards): void {
  try {
    localStorage.setItem(newCardsKeyFor(getActiveProfileId()), String(n));
  } catch {
    // storage blocked — the choice holds for this page only
  }
  window.dispatchEvent(new CustomEvent('da:newcardschange', { detail: n }));
}

/** Per-profile daily new pattern-card budget (Formen and Muster): `da:newpatterncards:<profileId>`.
    Stored, scoped and read exactly as the word budget above, and as device-local. */
export const NEW_PATTERN_CARDS_KEY = 'da:newpatterncards';

export function newPatternCardsKeyFor(profileId: string): string {
  return `${NEW_PATTERN_CARDS_KEY}:${profileId}`;
}

/** The active profile's daily new pattern-card budget; the default when nothing valid is stored. */
export function getDailyNewPatternCards(): PatternDailyNewCards {
  if (typeof localStorage === 'undefined') return PATTERN_DAILY_NEW_CARDS;
  try {
    return patternDailyNewCardsChoice(
      localStorage.getItem(newPatternCardsKeyFor(getActiveProfileId())),
    );
  } catch {
    return PATTERN_DAILY_NEW_CARDS;
  }
}

/** Same event as the word budget: every surface that shows a card count re-plans on either. */
export function setDailyNewPatternCards(n: PatternDailyNewCards): void {
  try {
    localStorage.setItem(newPatternCardsKeyFor(getActiveProfileId()), String(n));
  } catch {
    // storage blocked — the choice holds for this page only
  }
  window.dispatchEvent(new CustomEvent('da:newcardschange', { detail: n }));
}

/** The active profile's daily new-card budget for one card family. */
export function getDailyNewCardsFor(family: CardFamily): number {
  return family === 'pattern' ? getDailyNewPatternCards() : getDailyNewCards();
}

export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_KEY, theme);
}

export function retireCardInputMode(storage: Pick<Storage, 'removeItem'>): void {
  try {
    storage.removeItem(RETIRED_CARD_INPUT_KEY);
  } catch {
    /* storage refused — a stale key is harmless, nothing reads it */
  }
}

/**
 * Schreib-Assistent (local Ollama advisory feedback on `write` drafts).
 * Device-level, not profile-level: which model is installed is a property of
 * the machine, not of who is learning. Default **on** — safe because the
 * feature self-hides when the probe finds no local model.
 */
export function getAssistEnabled(): boolean {
  if (typeof localStorage === 'undefined') return true;
  return localStorage.getItem(ASSIST_KEY) !== 'off';
}

export function setAssistEnabled(on: boolean): void {
  localStorage.setItem(ASSIST_KEY, on ? 'on' : 'off');
}

/** The learner's chosen Ollama tag; resolution against the installed tags
    (first gemma*, else first) lives in chooseAssistModel (src/lib/assist.ts). */
export function getAssistModel(): string | null {
  return typeof localStorage !== 'undefined' ? localStorage.getItem(ASSIST_MODEL_KEY) : null;
}

export function setAssistModel(tag: string): void {
  localStorage.setItem(ASSIST_MODEL_KEY, tag);
}

/**
 * An explanation text: `en`/`ru` always authored, `uk`/`de` optional halves
 * that arrive content-wave by content-wave and fall back to `en`.
 *
 * WARNING: never pass a record whose `de` key is German *content* rather than
 * a German explanation half — e.g. a reading gloss, where `de` is the glossed
 * phrase itself. Under ExplainLang 'de', pick() would reveal the phrase as
 * its own gloss. Destructure such records to {en, ru, uk} at the call site
 * (see src/components/reading/ReadingText.tsx). Outcome records are fine:
 * their `de` is the German can-do, which IS the 'de'-mode explanation.
 */
export interface ExplainText {
  en: string;
  ru: string;
  uk?: string;
  de?: string;
}

/** The BCP 47 locale for dates and numbers written in an explanation-language sentence. */
export const EXPLAIN_LOCALE = {
  en: 'en-GB',
  ru: 'ru-RU',
  uk: 'uk-UA',
  de: 'de-DE',
} as const satisfies Record<ExplainLang, string>;

/** Pick the current-language variant of an explanation text. */
export function pick(lang: ExplainLang, text: ExplainText | undefined): string {
  if (!text) return '';
  if (lang === 'ru') return text.ru;
  if (lang === 'uk') return text.uk ?? text.en;
  if (lang === 'de') return text.de ?? text.en;
  return text.en;
}

/**
 * The second half of a flashcard's meaning side (`${en} · ${second}`) — the
 * gloss shown beside the always-present EN one. Each language sees only what
 * it chose: 'ru' shows the Russian gloss; 'uk' shows the Ukrainian one where
 * a translation wave has authored it — never Russian for a Ukrainian reader.
 * 'en' shows nothing: an EN-mode learner is never assumed to read Russian or
 * Ukrainian (owner ruling — an `en · ru` view leaked
 * Russian into the EN surface). 'de' shows nothing — a card's meaning side is
 * never German by construction (docs/adrs/0005-explanation-languages.md). `undefined` means "no
 * second half": the caller renders EN alone, with no separator — never
 * `en · en`. Display-only; card identity never carries a gloss language.
 * Keep the branches in lockstep with pick()/pickLang().
 */
export function pickSecond(
  lang: ExplainLang,
  text: { ru: string; uk?: string } | undefined,
): string | undefined {
  if (!text) return undefined;
  if (lang === 'ru') return text.ru;
  if (lang === 'uk') return text.uk || undefined;
  return undefined;
}

/**
 * The halves of a flashcard's meaning side, English first, without repeating the same
 * clarification in both visible languages. Full English remains the standalone/fallback prompt;
 * compact English is used only when a selected RU/UK half is actually present.
 */
export function meaningHalves(lang: ExplainLang, text: MeaningText): string[] {
  const second = pickSecond(lang, { ru: text.ru, uk: text.uk });
  return second ? [text.enCompact ?? text.en, second] : [text.en];
}

/** A flashcard's meaning side as one line. */
export function cardMeaning(lang: ExplainLang, text: MeaningText): string {
  return meaningHalves(lang, text).join(' · ');
}

interface MeaningText {
  en: string;
  enCompact?: string;
  ru: string;
  uk?: string;
}

/**
 * The language pick() actually resolves to for this record — for the `lang`
 * attribute of an element showing picked text. Under 'uk'/'de' the text may be
 * the EN fallback, and stamping the raw ExplainLang there would have a screen
 * reader pronounce English with Ukrainian/German rules. Keep the branches in
 * lockstep with pick() above.
 */
export function pickLang(lang: ExplainLang, text: ExplainText | undefined): ExplainLang {
  if (!text) return 'en';
  if (lang === 'ru') return 'ru';
  if (lang === 'uk') return text.uk ? 'uk' : 'en';
  if (lang === 'de') return text.de ? 'de' : 'en';
  return 'en';
}
