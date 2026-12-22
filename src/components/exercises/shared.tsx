import { useEffect, useRef, type ReactNode } from 'react';
import { emphasize } from '@da/renderers/emphasis';
import type { Bilingual } from '@da/schema';
import type { CriterionAssessment, PracticePayload } from '../../lib/store';
import { pick, type ExplainLang } from '../../lib/prefs';
import { t } from '../../lib/strings';
import { useUiLang } from '../hooks';
import SpeakerButton from '../SpeakerButton';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  criterionMet: { en: 'Met', ru: 'Получилось', uk: 'Вдалося', de: 'Erfüllt' },
  criterionNeedsWork: { en: 'Needs work', ru: 'Исправить', uk: 'Доопрацювати', de: 'Nachbessern' },
  correctAnswer: {
    en: 'Correct answer: ',
    ru: 'Правильный ответ: ',
    uk: 'Правильна відповідь: ',
    de: 'Richtige Antwort: ',
  },
  alsoPossible: {
    en: 'Also possible:',
    ru: 'Также можно:',
    uk: 'Також можна:',
    de: 'Auch richtig:',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

export interface ItemResult {
  /** fully correct */
  correct: boolean;
  /** learner's answer, serialized for the attempt log */
  given: string;
  /** partial credit for multi-part items (cloze/match/table); totalParts ≥ 1 when present */
  correctParts?: number;
  totalParts?: number;
  /** open production is useful practice but not automatically verified */
  evidence?: 'verified' | 'practice';
  /** what the learner actually did, independent of the target outcome's CEFR mode */
  responseMode?: 'selection' | 'writing' | 'listening' | 'spoken-production' | 'spoken-interaction';
  practice?: PracticePayload;
  /**
   * Focus attribution. Undefined leaves the item's own `focus` tag in place; `null`
   * disclaims it, when the item was failed for a reason that tag is not about. See
   * `focusForAttempt` in src/lib/evidence.ts.
   */
  focus?: string | null;
  /** Explicit focus verdict for free-typed tasks; unknown is preferable to guessed attribution. */
  focusEvidence?: 'retained' | 'failed' | 'unknown';
}

export interface ItemProps<T> {
  item: T;
  lang: ExplainLang;
  /** called exactly once, when the learner submits */
  onResult: (result: ItemResult) => void;
  /** after submission the item is locked and shows its state */
  locked: boolean;
  /**
   * Advance to the next item. Rendered by ActionRow in the very slot the Prüfen
   * button occupied, so checking an answer never moves the button under the
   * learner's finger.
   */
  onNext: () => void;
  /** label for the advance button — "Weiter →" or the runner's end-of-set wording */
  nextLabel: string;
}

/** Honest criterion review: every row must be considered, but none must be claimed as met. */
export function CriterionReview({
  entries,
  values,
  onChange,
  lang,
}: {
  entries: Bilingual[];
  values: Array<CriterionAssessment | undefined>;
  onChange: (values: Array<CriterionAssessment | undefined>) => void;
  lang: ExplainLang;
}) {
  return (
    <div className="space-y-3">
      {entries.map((entry, index) => (
        <div key={index} className="rounded-md border border-stone-200 p-3 dark:border-stone-700">
          <p className="text-sm">{pick(lang, entry)}</p>
          <div className="mt-2 flex gap-2" role="group" aria-label={pick(lang, entry)}>
            {(['met', 'needs-work'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={values[index] === value}
                onClick={() =>
                  onChange(values.map((current, i) => (i === index ? value : current)))
                }
                className={`rounded-md border px-3 py-1.5 text-xs font-medium ${values[index] === value ? (value === 'met' ? 'border-green-600 bg-green-50 text-green-800 dark:bg-green-950/30 dark:text-green-300' : 'border-amber-600 bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300') : 'border-stone-300 text-stone-500 dark:border-stone-600'}`}
              >
                {value === 'met' ? pick(lang, UI.criterionMet) : pick(lang, UI.criterionNeedsWork)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function Instruction({ text, lang }: { text?: Bilingual; lang: ExplainLang }) {
  if (!text) return null;
  return <p className="mb-3 text-sm text-stone-500 dark:text-stone-400">{pick(lang, text)}</p>;
}

export function Translation({ text, lang }: { text?: Bilingual; lang: ExplainLang }) {
  if (!text) return null;
  return (
    <p className="mt-2 text-sm italic text-stone-400 dark:text-stone-500">{pick(lang, text)}</p>
  );
}

/** Prüfen and Weiter share these metrics, so swapping one for the other moves nothing. */
export const ACTION_BUTTON =
  'min-h-11 rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-40 sm:min-h-0 sm:py-1.5';

/**
 * Because Weiter takes over the very pixels Prüfen occupied, a double-click or
 * double-tap on Prüfen would land its second click on Weiter and skip past the
 * feedback the learner never got to read. Swallow clicks that arrive within this
 * window of the swap — a real "next" click always comes later than a stray one.
 */
const SWAP_GUARD_MS = 500;

function VerdictChip({ correct }: { correct: boolean }) {
  const uiLang = useUiLang();
  return (
    <span
      lang={uiLang}
      className={`text-sm font-semibold ${
        correct ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'
      }`}
    >
      {correct ? t('verdict.correct', uiLang) : t('verdict.wrong', uiLang)}
    </span>
  );
}

/**
 * The item's one and only action slot: Prüfen turns into Weiter *in place*, so the
 * button keeps its exact position when an answer is checked and the learner never
 * has to chase it down the page. The verdict sits after the button (never before,
 * or it would push the button sideways) and Feedback renders below the row.
 *
 * Items that submit on click instead of on Prüfen (mc, match) pass no `onCheck`:
 * the slot then holds a disabled Weiter from the start, reserving the same height.
 */
export function ActionRow({
  checked,
  correct,
  onCheck,
  checkDisabled,
  onNext,
  nextLabel,
}: {
  checked: boolean;
  correct: boolean;
  onCheck?: () => void;
  checkDisabled?: boolean;
  onNext: () => void;
  nextLabel: string;
}) {
  const uiLang = useUiLang();
  // Only the Prüfen→Weiter swap needs the guard; items that submit on click (mc,
  // match) never had a button in this slot to double-click in the first place.
  const swappedAt = useRef(0);
  useEffect(() => {
    if (checked && onCheck) swappedAt.current = Date.now();
  }, [checked, onCheck]);

  function handleNext() {
    if (onCheck && Date.now() - swappedAt.current < SWAP_GUARD_MS) return;
    onNext();
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      {onCheck && !checked ? (
        <button
          type="button"
          onClick={onCheck}
          disabled={checkDisabled}
          className={`${ACTION_BUTTON} bg-amber-600 text-white hover:bg-amber-700`}
        >
          {t('action.check', uiLang)}
        </button>
      ) : (
        <button
          type="button"
          onClick={handleNext}
          disabled={!checked}
          className={`${ACTION_BUTTON} bg-stone-800 text-white hover:bg-stone-700 dark:bg-stone-200 dark:text-stone-900 dark:hover:bg-stone-300`}
        >
          {nextLabel}
        </button>
      )}
      {/* Mounted before there is a verdict: a live region that arrives together with its text is
          not announced. It holds the verdict alone; the answer and the explanation follow this
          row in reading order, so they are read once, when the learner goes on. */}
      <span role="status">{checked && <VerdictChip correct={correct} />}</span>
    </div>
  );
}

/**
 * The teaching half of a checked answer: correct solution + explanation, rendered
 * *below* the ActionRow so it can grow to any height without displacing the button.
 * The Richtig/Falsch verdict itself lives in the row (VerdictChip), which is why a
 * correct answer with nothing left to say renders nothing at all. The row is also what a
 * screen reader announces; this box is not a live region.
 */
export function Feedback({
  correct,
  correctAnswer,
  correctAnswerLabel,
  note,
  explain,
  lang,
  speakText,
  alternatives,
}: {
  correct: boolean;
  correctAnswer?: ReactNode;
  /** Override the default "Correct answer" label, e.g. for a minimal correction. */
  correctAnswerLabel?: string;
  /**
   * Shown whether or not the answer was correct — for the things worth saying about
   * an answer that still counts, such as the spelling of an otherwise right sentence.
   */
  note?: ReactNode;
  explain?: Bilingual;
  lang: ExplainLang;
  /** German text to offer for playback next to the correct answer */
  speakText?: string;
  /** Other authored, equally correct renderings; shown only after submission. */
  alternatives?: string[];
}) {
  const uiLang = useUiLang();
  const showAnswer = !correct && !!correctAnswer;
  const showAlternatives = !!alternatives?.length;
  if (!showAnswer && !note && !explain && !showAlternatives) return null;

  return (
    <div
      className={`mt-4 rounded-md border px-4 py-3 text-sm ${
        correct
          ? 'border-green-300 bg-green-50 text-green-900 dark:border-green-700 dark:bg-green-950 dark:text-green-200'
          : 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200'
      }`}
    >
      {showAnswer && (
        <p>
          {correctAnswerLabel ?? pick(lang, UI.correctAnswer)}
          <span lang="de" className="font-medium">
            {correctAnswer}
          </span>
          {speakText && <SpeakerButton text={speakText} className="ml-1" />}
        </p>
      )}
      {note && <div className={showAnswer ? 'mt-2' : undefined}>{note}</div>}
      {showAlternatives && (
        <div className={showAnswer || note ? 'mt-2' : undefined}>
          <p className="font-medium">{pick(lang, UI.alsoPossible)}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5" lang="de">
            {alternatives.map((alternative) => (
              <li key={alternative}>{alternative}</li>
            ))}
          </ul>
        </div>
      )}
      {!correct && explain && (
        <p className={showAnswer || note || showAlternatives ? 'mt-2' : undefined}>
          {emphasize(pick(lang, explain))}
        </p>
      )}
      {correct && explain && (
        <details>
          <summary className="cursor-pointer text-xs font-medium any-pointer-coarse:py-3.5 opacity-70 hover:opacity-100">
            {t('verdict.why', uiLang)}
          </summary>
          <p className="mt-1">{emphasize(pick(lang, explain))}</p>
        </details>
      )}
    </div>
  );
}
