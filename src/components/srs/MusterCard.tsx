/**
 * A Muster card: an authored pattern typed into the gap of a sentence frame
 * (docs/adrs/0029-pattern-cards-are-a-second-card-family.md).
 *
 * The question side shows the kind, the frame with the gap as an inline input, and the frame's
 * meaning in the learner's languages — the frame, not a bare gloss, selects the answer. It never
 * shows the citation form or its gloss before the answer. An Umformung card shows its source German
 * above the frame and a Deklination card its phrase in the nominative; the gap of both is several
 * words long and is an input on a line of its own at the card's full width. Umformung, Deklination
 * and Präposition cards say what to type. The answer side shows the whole sentence with the filling
 * marked, the verdict, the right filling and what was typed when it was wrong, the other correct
 * fillings, then the citation form with its gloss and the entry's note.
 *
 * Like `FormenCard`, the component owns its input and verdict, never the schedule: it reports one
 * FSRS grade and its verdict through `onGrade`. Which frame it shows is the caller's
 * (`musterFrameIndex`, src/lib/srs.ts). Mount it with `key={card.id + showing}` so a card that
 * returns after "Again" starts empty.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { MUSTER_GAP, type MusterKind } from '@da/schema';
import { Rating, type CardDef, type Grade } from '../../lib/srs';
import {
  checkMuster,
  diffExpected,
  GERMAN_INPUT_KEYS,
  normalizeTyped,
  type MusterVerdict,
} from '../../lib/typing';
import { cardMeaning, pick } from '../../lib/prefs';
import { t, type StringKey } from '../../lib/strings';
import { gapWidthCh } from '../exercises/Cloze';
import ReportMistake from '../ReportMistake';
import SpeakerButton from '../SpeakerButton';
import { useExplainLang, useUiLang } from '../hooks';

/** The kind label. German grammar terms, as the Formen labels are, so they do not follow the chrome. */
const KIND_LABEL: Record<MusterKind, string> = {
  rektion: 'Rektion',
  kollokation: 'Kollokation',
  redemittel: 'Redemittel',
  umformung: 'Umformung',
  deklination: 'Deklination',
  praeposition: 'Präposition',
};

/** What to type, for the kinds whose frame does not say it by itself. */
const KIND_TASK: Partial<Record<MusterKind, StringKey>> = {
  umformung: 'flashcards.taskUmformung',
  deklination: 'flashcards.taskDeklination',
  praeposition: 'flashcards.taskPraeposition',
};

interface Props {
  card: CardDef;
  /** which of the card's frames to show (`musterFrameIndex`) */
  frameIndex: number;
  /** the learner's grade and the verdict (for the retry rule) */
  onGrade: (grade: Grade, verdict: MusterVerdict['verdict']) => void;
}

export default function MusterCard({ card, frameIndex, onGrade }: Props) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const muster = card.muster!;
  const frame = muster.frames[frameIndex] ?? muster.frames[0]!;
  const [before, after] = splitFrame(frame.de);
  // A clause or a phrase, the gap of every frame with a `from`, does not fit inline on a phone: it
  // gets the card's width, whatever is typed. Only the punctuation that closes the gap stays beside
  // it; the rest of the sentence would squeeze the input, so it follows on the next line.
  const wideGap = frame.from !== undefined;
  const close = wideGap ? (/^\p{P}*/u.exec(after)?.[0] ?? '') : '';
  const task = KIND_TASK[muster.kind];
  const taskId = useId();
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<MusterVerdict | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // timeStamp of the keydown that submitted the answer: the same event bubbles on to window
  // after the verdict renders and must not also confirm the suggested grade.
  const submitTs = useRef(0);

  const correct = result?.verdict.kind === 'correct';
  const suggested: Grade = correct ? Rating.Good : Rating.Again;

  useEffect(() => {
    input.current?.focus();
  }, []);

  useEffect(() => {
    if (!result) return;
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
    if (!result) return;
    onGrade(g, result.verdict);
  }

  function check() {
    if (result || normalizeTyped(typed) === '') return;
    setResult(checkMuster(typed, frame, muster.kind));
  }

  function insertChar(ch: string) {
    const el = input.current;
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    setTyped(el.value.slice(0, start) + ch + el.value.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + 1, start + 1);
    });
  }

  const given = normalizeTyped(typed);
  const meaning = cardMeaning(lang, { en: frame.en, ru: frame.ru, uk: frame.uk });
  const filled = result ? `${before}${result.filling}${after}` : '';

  const gapInput = (
    <input
      ref={input}
      type="text"
      lang="de"
      aria-label={t('flashcards.musterGap', uiLang)}
      aria-describedby={task && taskId}
      value={typed}
      onChange={(e) => setTyped(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        e.stopPropagation();
        submitTs.current = e.timeStamp;
        check();
      }}
      style={wideGap ? undefined : { width: `${gapWidthCh(typed)}ch` }}
      className={
        wideGap
          ? 'min-h-11 min-w-0 flex-1 rounded border-b-2 border-stone-400 bg-transparent px-1 text-center outline-none focus:border-amber-500'
          : 'mx-1 min-h-11 max-w-full rounded border-b-2 border-stone-400 bg-transparent px-1 text-center outline-none focus:border-amber-500 sm:min-h-0'
      }
      autoCapitalize="off"
      autoCorrect="off"
      autoComplete="off"
      spellCheck={false}
    />
  );

  return (
    <div className="rounded-lg border border-stone-200 bg-white p-3 dark:border-stone-700 dark:bg-stone-800 sm:p-8">
      <p className="text-center text-xs uppercase tracking-wide text-stone-400">
        {t('flashcards.dirMuster', uiLang)} · <span lang="de">{KIND_LABEL[muster.kind]}</span>
      </p>
      {task && (
        <p id={taskId} className="mt-2 text-center text-sm text-stone-500 dark:text-stone-400">
          {t(task, uiLang)}
        </p>
      )}

      {/* The frame, with the gap inline. After checking, the same line becomes the whole
          sentence with the filling marked: green when right, the missed letters when wrong. */}
      {frame.from !== undefined && (
        <p
          lang="de"
          data-from
          className="mt-3 text-center text-base text-stone-600 dark:text-stone-300 sm:mt-4 sm:text-xl"
        >
          {frame.from}
        </p>
      )}
      <p lang="de" className="mt-3 text-center text-lg leading-loose sm:mt-4 sm:text-2xl">
        <span>{before}</span>
        {result === null ? (
          wideGap ? (
            // The gap's own line: the input takes the width, the closing punctuation stays beside it.
            <span className="my-1 flex items-end gap-1">
              {gapInput}
              <span>{close}</span>
            </span>
          ) : (
            gapInput
          )
        ) : correct ? (
          <mark
            data-filling="correct"
            className="rounded bg-green-100 font-semibold text-green-800 dark:bg-green-900/50 dark:text-green-300"
          >
            {result.filling}
          </mark>
        ) : (
          <span
            data-filling="wrong"
            className="font-semibold underline decoration-red-400 decoration-2 underline-offset-4"
          >
            {diffExpected(result.filling, given).map((seg, k) =>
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
          </span>
        )}
        <span>{result === null ? after.slice(close.length) : after}</span>
        {result && <SpeakerButton text={filled} className="ml-1 text-stone-400" />}
      </p>
      <p className="mt-1 text-center text-sm text-stone-500 dark:text-stone-400">{meaning}</p>

      {result === null && (
        <div className="mt-4 sm:mt-6">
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
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={check}
              className="rounded-md bg-stone-800 px-6 py-2 font-semibold text-white hover:bg-stone-700 dark:bg-stone-200 dark:text-stone-900 dark:hover:bg-stone-300"
            >
              {t('action.check', uiLang)}
            </button>
          </div>
        </div>
      )}
      <div
        className={
          result
            ? 'mt-6 border-t border-stone-200 pt-6 text-center dark:border-stone-700'
            : undefined
        }
      >
        {/* Mounted with the question, so that a screen reader announces what arrives in it. */}
        <p
          role="status"
          className={`text-sm font-semibold ${correct ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}
        >
          {result && (
            <>
              <span>
                {correct
                  ? t('flashcards.typedCorrect', uiLang)
                  : t('flashcards.typedWrong', uiLang)}
              </span>
              <span lang="de" className="sr-only">
                {' '}
                {filled}
              </span>
            </>
          )}
        </p>
        {result && (
          <>
            {!correct && (
              <p data-right-filling className="mt-2 text-lg">
                {t('flashcards.rightFilling', uiLang)} <strong lang="de">{result.filling}</strong>
              </p>
            )}
            {!correct && given !== '' && (
              <p className="mt-1 text-sm text-stone-400">
                {t('flashcards.yourInput', uiLang)}{' '}
                <span lang="de" className="line-through">
                  {given}
                </span>
              </p>
            )}
            {result.verdict.kind === 'umlaut' && (
              <p lang="de" className="mt-1 text-sm font-medium text-amber-700 dark:text-amber-400">
                Umlaute!
              </p>
            )}
            {result.alternates.length > 0 && (
              <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
                {t('flashcards.alsoCorrect', uiLang)}{' '}
                <span lang="de">{result.alternates.join(' · ')}</span>
              </p>
            )}
            <p className="mt-4 text-base">
              <strong lang="de" data-citation>
                {muster.citation}
              </strong>
              <span className="ml-2 text-stone-500 dark:text-stone-400">
                {cardMeaning(lang, { en: card.en, ru: card.ru, uk: card.uk })}
              </span>
            </p>
            {card.note && (
              <p className="mt-3 text-left text-xs text-stone-500 dark:text-stone-400">
                {pick(lang, card.note)}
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
            <ReportMistake
              className="mt-4"
              target={{ kind: 'card', id: card.id }}
              given={`${frameIndex + 1}: ${given}`}
            />
          </>
        )}
      </div>
    </div>
  );
}

/** The frame's text before and after its one gap (the schema guarantees exactly one). */
function splitFrame(frame: string): [string, string] {
  const at = frame.indexOf(MUSTER_GAP);
  return at < 0 ? [frame, ''] : [frame.slice(0, at), frame.slice(at + MUSTER_GAP.length)];
}
