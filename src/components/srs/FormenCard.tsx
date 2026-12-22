/**
 * A Formen card: a word's forms typed from its headword (docs/adrs/0029-pattern-cards-are-a-second-card-family.md).
 *
 * A noun asks for its plural with the article (one field); a strong or mixed verb asks for the
 * er/sie forms of Präsens, Präteritum and Perfekt (three fields). Every field is graded by the
 * production card's rules (`checkFormen`, src/lib/typing.ts); the card passes only when every
 * part is right, and after checking each part shows its own verdict, the correct form with the
 * missed letters marked, and what was typed.
 *
 * The component owns its inputs and verdict, never the schedule: it reports one FSRS grade and
 * the card's summary verdict through `onGrade`, and the caller writes the grade and applies the
 * retry rule exactly as for any other card. Mount it with `key={card.id + showing}` so a card
 * that returns after "Again" starts empty.
 */
import { useEffect, useRef, useState } from 'react';
import { Rating, type CardDef, type FormenPart, type Grade } from '../../lib/srs';
import {
  checkFormen,
  diffExpected,
  formenSummary,
  GERMAN_INPUT_KEYS,
  normalizeTyped,
  shownAnswer,
  type AnswerVerdict,
  type FormenVerdict,
} from '../../lib/typing';
import { cardMeaning } from '../../lib/prefs';
import { t } from '../../lib/strings';
import ReportMistake from '../ReportMistake';
import SpeakerButton from '../SpeakerButton';
import { useExplainLang, useUiLang } from '../hooks';

/**
 * The label in front of each field. German grammar terms, as every table drill in the course
 * prints them, so they do not follow the chrome language. The Perfekt label names both
 * auxiliaries: which one the verb takes is part of the answer.
 */
const PART_LABEL: Record<FormenPart['key'], string> = {
  plural: 'Plural',
  praesens: 'Präsens · er/sie …',
  praeteritum: 'Präteritum · er/sie …',
  perfekt: 'Perfekt · er/sie hat/ist …',
};

function partHint(v: AnswerVerdict): string | null {
  if (v.kind === 'article') return `Artikel: ${v.article}`;
  if (v.kind === 'umlaut') return 'Umlaute!';
  return null;
}

interface Props {
  card: CardDef;
  /** the learner's grade and the card's summary verdict (for the retry rule) */
  onGrade: (grade: Grade, verdict: AnswerVerdict) => void;
}

export default function FormenCard({ card, onGrade }: Props) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const parts = card.forms ?? [];
  const [typed, setTyped] = useState<string[]>(() => parts.map(() => ''));
  const [verdict, setVerdict] = useState<FormenVerdict | null>(null);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  const focused = useRef(0);
  // timeStamp of the keydown that submitted the answer: the same event bubbles on to window
  // after the verdict renders and must not also confirm the suggested grade.
  const submitTs = useRef(0);

  const suggested: Grade = verdict?.pass ? Rating.Good : Rating.Again;

  useEffect(() => {
    inputs.current[0]?.focus();
  }, []);

  useEffect(() => {
    if (!verdict) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key === '1' || ev.key === '2') {
        ev.preventDefault();
        grade(ev.key === '1' ? Rating.Again : Rating.Good);
      } else if (ev.key === 'Enter' && ev.timeStamp !== submitTs.current) {
        ev.preventDefault();
        grade(suggested);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function grade(g: Grade) {
    if (!verdict) return;
    onGrade(g, formenSummary(verdict));
  }

  function check() {
    setVerdict(checkFormen(typed, parts));
  }

  function insertChar(ch: string) {
    const i = focused.current;
    const el = inputs.current[i];
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    setTyped((all) =>
      all.map((v, k) => (k === i ? el.value.slice(0, start) + ch + el.value.slice(end) : v)),
    );
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + 1, start + 1);
    });
  }

  const headword = shownAnswer(card);
  const meaning = cardMeaning(lang, {
    en: card.en,
    enCompact: card.enCompact,
    ru: card.ru,
    uk: card.uk,
  });

  return (
    <div className="rounded-lg border border-stone-200 bg-white p-3 dark:border-stone-700 dark:bg-stone-800 sm:p-8">
      <p className="text-center text-xs uppercase tracking-wide text-stone-400">
        {t('flashcards.dirFormen', uiLang)}
      </p>
      <p lang="de" className="mt-3 text-center text-xl font-bold sm:mt-4 sm:text-3xl">
        {headword}
        <SpeakerButton text={headword} className="ml-2 text-stone-400" />
      </p>
      <p className="mt-1 text-center text-sm text-stone-500 dark:text-stone-400">{meaning}</p>

      <form
        className="mt-4 space-y-3 sm:mt-8"
        onSubmit={(e) => {
          e.preventDefault();
          if (!verdict) check();
        }}
      >
        {parts.map((part, i) => {
          const v = verdict?.parts[i];
          const given = normalizeTyped(typed[i] ?? '');
          const id = `formen-${card.id}-${part.key}`;
          return (
            <div key={part.key}>
              <label
                htmlFor={id}
                lang="de"
                className="block text-xs font-medium text-stone-500 dark:text-stone-400"
              >
                {PART_LABEL[part.key]}
              </label>
              {v ? (
                <div className="mt-1" data-part={part.key} data-correct={v.kind === 'correct'}>
                  <p lang="de" className="text-lg font-semibold">
                    <span
                      aria-hidden="true"
                      className={
                        v.kind === 'correct'
                          ? 'mr-2 text-green-600 dark:text-green-400'
                          : 'mr-2 text-red-600 dark:text-red-400'
                      }
                    >
                      {v.kind === 'correct' ? '✓' : '✗'}
                    </span>
                    {v.kind === 'correct'
                      ? part.answer
                      : diffExpected(part.answer, given).map((seg, k) =>
                          seg.miss ? (
                            <mark
                              key={k}
                              className="rounded bg-red-100 px-0.5 text-red-700 dark:bg-red-900/50 dark:text-red-300"
                            >
                              {seg.text}
                            </mark>
                          ) : (
                            <span key={k}>{seg.text}</span>
                          ),
                        )}
                  </p>
                  {/* A second standard form is accepted and named, never shown as the answer. */}
                  {part.accept?.length ? (
                    <p className="text-sm text-stone-500 dark:text-stone-400">
                      {t('flashcards.alsoCorrect', uiLang)}{' '}
                      <span lang="de">{part.accept.join(' · ')}</span>
                    </p>
                  ) : null}
                  {v.kind !== 'correct' && given !== '' && (
                    <p className="text-sm text-stone-400">
                      {t('flashcards.yourInput', uiLang)}{' '}
                      <span lang="de" className="line-through">
                        {given}
                      </span>
                    </p>
                  )}
                  {partHint(v) && (
                    <p lang="de" className="text-sm font-medium text-amber-700 dark:text-amber-400">
                      {partHint(v)}
                    </p>
                  )}
                </div>
              ) : (
                <input
                  id={id}
                  ref={(el) => {
                    inputs.current[i] = el;
                  }}
                  lang="de"
                  type="text"
                  value={typed[i] ?? ''}
                  onFocus={() => {
                    focused.current = i;
                  }}
                  onChange={(e) => {
                    const value = e.target.value;
                    setTyped((all) => all.map((old, k) => (k === i ? value : old)));
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    e.stopPropagation();
                    submitTs.current = e.timeStamp;
                    // Enter moves to the next field; on the last one it checks the card.
                    if (i < parts.length - 1) inputs.current[i + 1]?.focus();
                    else check();
                  }}
                  autoCapitalize="off"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-lg text-stone-900 outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 dark:border-stone-600 dark:bg-stone-900 dark:text-stone-100"
                />
              )}
            </div>
          );
        })}

        {!verdict && (
          <>
            <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
              {GERMAN_INPUT_KEYS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  lang="de"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertChar(ch)}
                  className="min-h-11 w-11 rounded-md sm:min-h-10 sm:w-10 border border-stone-300 py-1 text-sm font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-600 dark:text-stone-200 dark:hover:bg-stone-700 sm:min-h-0 sm:w-9"
                >
                  {ch}
                </button>
              ))}
            </div>
            <div className="text-center">
              <button
                type="submit"
                className="rounded-md bg-stone-800 px-6 py-2 font-semibold text-white hover:bg-stone-700 dark:bg-stone-200 dark:text-stone-900 dark:hover:bg-stone-300"
              >
                {t('action.check', uiLang)}
              </button>
            </div>
          </>
        )}
      </form>

      <div
        className={
          verdict
            ? 'mt-6 border-t border-stone-200 pt-6 text-center dark:border-stone-700'
            : undefined
        }
      >
        {/* Mounted with the question, so that a screen reader announces what arrives in it. */}
        <p
          role="status"
          className={`text-sm font-semibold ${verdict?.pass ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}
        >
          {verdict && (
            <>
              <span>
                {verdict.pass
                  ? t('flashcards.typedCorrect', uiLang)
                  : t('flashcards.typedWrong', uiLang)}
              </span>
              <span lang="de" className="sr-only">
                {' '}
                {parts.map((part) => part.answer).join(' · ')}
              </span>
            </>
          )}
        </p>
        {verdict && (
          <>
            {card.exampleDe && (
              <p lang="de" className="mt-4 text-sm italic text-stone-600 dark:text-stone-300">
                {card.exampleDe}
                <SpeakerButton text={card.exampleDe} className="ml-1 not-italic text-stone-400" />
              </p>
            )}
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {(
                [
                  [Rating.Again, 'grade.again', 'bg-red-600 hover:bg-red-700'],
                  [Rating.Good, 'grade.good', 'bg-green-600 hover:bg-green-700'],
                ] as const
              ).map(([g, label, cls]) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => grade(g)}
                  className={`min-h-11 rounded-md px-3 py-2 text-sm font-semibold text-white sm:min-h-0 sm:px-4 ${cls} ${
                    g === suggested
                      ? 'ring-2 ring-stone-900 ring-offset-2 ring-offset-white dark:ring-stone-100 dark:ring-offset-stone-800'
                      : ''
                  }`}
                >
                  {t(label, uiLang)}
                </button>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-stone-400">
              ↵ {suggested === Rating.Good ? t('grade.good', uiLang) : t('grade.again', uiLang)} ·
              1–2
            </p>
            {/* What was typed travels with the report, one part per field, in the card's order. */}
            <ReportMistake
              className="mt-4"
              target={{ kind: 'card', id: card.id }}
              given={typed.map(normalizeTyped).join(' · ')}
            />
          </>
        )}
      </div>
    </div>
  );
}
