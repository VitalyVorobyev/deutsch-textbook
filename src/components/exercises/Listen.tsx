import { useRef, useState } from 'react';
import type { z } from 'zod';
import type { listenItemSchema } from '@da/schema';
import { dictationMatches, normalizeAnswer } from '@da/grading/cloze';
import { dictationSlip } from '@da/grading/production';
import { diffExpectedWords } from '@da/grading/worddiff';
import { GERMAN_INPUT_KEYS as SPECIAL_CHARS } from '../../lib/typing';
import { SLOW_RATE, speakGerman, ttsAvailable } from '../../lib/speech';
import { pick } from '../../lib/prefs';
import { t } from '../../lib/strings';
import { useUiLang } from '../hooks';
import { evaluateFocusEvidence } from '../../lib/evidence';
import { ActionRow, Feedback, Instruction, Translation, type ItemProps } from './shared';

type ListenItem = z.infer<typeof listenItemSchema>;

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  noTts: {
    en: 'Audio is not available on this device — copy the sentence instead.',
    ru: 'Аудио на этом устройстве недоступно — перепишите предложение.',
    uk: 'Аудіо на цьому пристрої недоступне — перепишіть речення.',
    de: 'Auf diesem Gerät gibt es kein Audio — schreib den Satz stattdessen ab.',
  },
  placeholder: {
    en: 'Type what you hear…',
    ru: 'Напишите, что вы слышите…',
    uk: 'Напишіть, що ви чуєте…',
    de: 'Schreib, was du hörst…',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

/**
 * Dictation: the sentence is spoken via browser TTS (replayable, with a slow
 * variant), the learner types what they hear. Punctuation is ignored in
 * matching; capitalization counts. Without TTS the sentence is shown and the
 * item degrades to a copy/spelling task.
 */
export function Listen({ item, lang, onResult, locked, onNext, nextLabel }: ItemProps<ListenItem>) {
  const uiLang = useUiLang();
  const [value, setValue] = useState('');
  const [checked, setChecked] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const canTts = ttsAvailable();

  const isCorrect = dictationMatches(value, [item.text, ...item.accept]);

  function check() {
    if (checked || locked || value.trim() === '') return;
    setChecked(true);
    // The item is still wrong — dictation grades spelling. But its `focus` is a grammar tag,
    // so a mistyped noun must not be logged as the grammar confusion the item drills; that
    // would be a false entry in the one signal that steers training and drill authoring.
    const slipped =
      !isCorrect && [item.text, ...item.accept].some((target) => dictationSlip(value, target));
    // Only where the item declares predicates — see the note in Translate.tsx.
    const focusEvidence =
      item.focus && item.focus_evidence
        ? evaluateFocusEvidence(value, isCorrect, item.focus_evidence)
        : undefined;
    onResult({
      correct: isCorrect,
      given: normalizeAnswer(value),
      // Where the item authors predicates, they decide: anything they do not call a failure
      // is unknown. Where it does not, `dictationSlip` stays the only disclaimer — silencing
      // every unmatched miss corpus-wide inverts the weakness signal rather than honesty-gapping
      // it (see the measurement in Translate.tsx). A1 dictations all carry predicates; the
      // validator enforces it.
      //
      // An authored `failed` predicate also beats the slip. One edit away is exactly what the
      // item's own error can look like: `etwas neues` and `etwas Neue` are each one letter off
      // `etwas Neues`, and both are the `adjektiv-nomen` decision, not a typo. `dictationSlip`
      // cannot know which letters carry the grammar; the author who wrote the predicate does.
      ...(!isCorrect && focusEvidence !== 'failed' && (slipped || item.focus_evidence)
        ? { focus: null }
        : {}),
      focusEvidence,
    });
  }

  /** Insert a character at the caret position of the answer input. */
  function insertChar(ch: string) {
    if (checked) return;
    const el = inputRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    setValue(value.slice(0, start) + ch + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + 1, start + 1);
    });
  }

  const answerWords = item.text.split(/\s+/);
  const differs =
    checked && !isCorrect
      ? diffExpectedWords(answerWords, normalizeAnswer(value).split(/\s+/))
      : null;

  return (
    <div>
      <Instruction text={item.instruction} lang={lang} />
      {canTts ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => speakGerman(item.text)}
            className="min-h-11 rounded-md bg-stone-800 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-700 sm:min-h-0 sm:py-1.5 dark:bg-stone-200 dark:text-stone-900 dark:hover:bg-stone-300"
          >
            {t('action.play', uiLang)}
          </button>
          <button
            type="button"
            onClick={() => speakGerman(item.text, { rate: SLOW_RATE })}
            className="min-h-11 rounded-md border border-stone-300 px-4 py-2 text-sm font-semibold hover:border-amber-500 sm:min-h-0 sm:py-1.5 dark:border-stone-600"
          >
            {t('action.playSlow', uiLang)}
          </button>
        </div>
      ) : (
        <div className="mb-4">
          <p className="text-xs text-stone-400">{pick(lang, UI.noTts)}</p>
          <p lang="de" className="mt-1 text-lg font-medium">
            {item.text}
          </p>
        </div>
      )}
      <input
        ref={inputRef}
        type="text"
        lang="de"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && check()}
        disabled={checked}
        placeholder={pick(lang, UI.placeholder)}
        className={`w-full rounded-md border-2 bg-transparent px-3 py-2 text-lg outline-none ${
          checked
            ? isCorrect
              ? 'border-green-500 text-green-700 dark:text-green-400'
              : 'border-red-500 text-red-700 dark:text-red-400'
            : 'border-stone-300 focus:border-amber-500 dark:border-stone-600'
        }`}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
      />
      {/* flex-wrap: eight keys since Ä/Ö/Ü and é joined GERMAN_INPUT_KEYS, which
          overflows a narrow viewport if the row cannot break. */}
      <div className="mt-2 flex flex-wrap gap-1.5" aria-label={t('exercise.specialChars', uiLang)}>
        {SPECIAL_CHARS.map((ch) => (
          <button
            key={ch}
            type="button"
            lang="de"
            disabled={checked}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertChar(ch)}
            className="min-h-11 rounded-md border border-stone-300 px-3 py-1 text-base sm:min-h-10 hover:border-amber-500 disabled:opacity-40 dark:border-stone-600 dark:hover:border-amber-400 sm:min-h-0 sm:px-2.5 sm:py-0.5 sm:text-sm"
          >
            {ch}
          </button>
        ))}
      </div>
      <ActionRow
        checked={checked}
        correct={isCorrect}
        onCheck={check}
        checkDisabled={value.trim() === ''}
        onNext={onNext}
        nextLabel={nextLabel}
      />
      {checked && (
        <>
          <Feedback
            correct={isCorrect}
            correctAnswer={
              differs &&
              answerWords.map((w, i) => (
                <span key={i}>
                  {i > 0 && ' '}
                  {differs[i] ? (
                    <mark className="rounded bg-red-200 px-0.5 text-red-900 dark:bg-red-800 dark:text-red-100">
                      {w}
                    </mark>
                  ) : (
                    w
                  )}
                </span>
              ))
            }
            explain={item.explain}
            lang={lang}
            speakText={item.text}
          />
          {isCorrect && (
            <p lang="de" className="mt-2 text-lg font-medium">
              {item.text}
            </p>
          )}
          <Translation text={item.translation} lang={lang} />
        </>
      )}
    </div>
  );
}
