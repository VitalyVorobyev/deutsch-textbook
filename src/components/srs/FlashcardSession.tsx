import { useEffect, useRef, useState } from 'react';
import {
  Rating,
  directionFamily,
  gradeCard,
  musterFrameIndex,
  type CardDef,
  type CardFamily,
  type Grade,
} from '../../lib/srs';
import { planReview, type ReviewGate } from '../../lib/decks';
import {
  getAttempts,
  getCardStates,
  getLearningGoal,
  getTopicsState,
  withReadRetry,
  type CardStates,
} from '../../lib/store';
import { gradeCardDurably, hasSeenData } from '../../lib/write-journal';
import { recordMiss, requeueAfter, type MissRecord } from '../../lib/requeue';
import ProgressLoadError from '../ProgressLoadError';
import {
  cardMeaning,
  getCardInputMode,
  getDailyNewCards,
  pick,
  setCardInputMode,
  type CardInputMode,
} from '../../lib/prefs';
import { t, type StringKey } from '../../lib/strings';
import {
  checkCardAnswer,
  diffExpected,
  GERMAN_INPUT_KEYS,
  normalizeTyped,
  shownAnswer,
  type AnswerVerdict,
} from '../../lib/typing';
import { SLOW_RATE, speakGerman, ttsAvailable } from '../../lib/speech';
import SpeakerButton from '../SpeakerButton';
import LoadingNote from '../LoadingNote';
import ReportMistake from '../ReportMistake';
import FormenCard from './FormenCard';
import MusterCard from './MusterCard';
import { whenStartupSyncSettled } from '../../lib/sync-status';
import { useExplainLang, useUiLang } from '../hooks';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  allDone: { en: 'All done for now!', ru: 'На сегодня всё!' },
  cardsReviewed: { en: 'Cards reviewed', ru: 'Карточек повторено' },
  noCardsDue: { en: 'No cards due for review.', ru: 'Нет карточек к повторению.' },
  remaining: { en: 'Remaining', ru: 'Осталось' },
  reveal: { en: 'Reveal', ru: 'Показать' },
} as const satisfies Record<string, { en: string; ru: string }>;

interface Props {
  cards: CardDef[];
  /** when set, never-graded cards are limited to eligible decks (due cards
      always pass) — the per-deck page omits it, studying a deck is an opt-in */
  gate?: ReviewGate;
  /** a pre-planned queue (e.g. from SessionFlow's planReview) — when given,
      this session skips its own planning and reviews exactly these cards */
  queue?: CardDef[];
  /** called once, exactly when the review queue runs empty */
  onFinished?: () => void;
  /** the card family this session plans when it plans its own queue (default `vocab`) */
  family?: CardFamily;
}

interface SessionStats {
  reviewed: number;
  again: number;
}

// Two-button grading: recall failed vs. recalled. FSRS still receives valid
// Grades; the noisier Hard/Easy self-ratings are dropped — and on the typed
// production direction the objective verdict already pre-selects Good/Again.
const GRADE_BUTTONS: Array<{ grade: Grade; label: StringKey; cls: string }> = [
  { grade: Rating.Again, label: 'grade.again', cls: 'bg-red-600 hover:bg-red-700' },
  { grade: Rating.Good, label: 'grade.good', cls: 'bg-green-600 hover:bg-green-700' },
];

function verdictHint(v: AnswerVerdict, canonical: string, given: string): string | null {
  if (v.kind === 'article') {
    return v.givenArticle
      ? `Artikel: ${canonical}, nicht ${v.givenArticle} ${v.noun}`
      : `Artikel nicht vergessen: ${canonical}`;
  }
  if (v.kind === 'umlaut') {
    return `Umlaute! ${canonical}, nicht ${given}`;
  }
  return null;
}

export default function FlashcardSession({
  cards,
  gate,
  queue: presetQueue,
  onFinished,
  family = 'vocab',
}: Props) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const [queue, setQueue] = useState<CardDef[] | null>(null);
  const [states, setStates] = useState<CardStates>({});
  const [loadError, setLoadError] = useState(false);
  const [loadRound, setLoadRound] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const canTts = ttsAvailable();
  const [inputMode, setInputMode] = useState<CardInputMode>(() => {
    const m = getCardInputMode();
    return m === 'listen' && !ttsAvailable() ? 'typed' : m;
  });
  const [typed, setTyped] = useState('');
  const [verdict, setVerdict] = useState<AnswerVerdict | null>(null);
  const [stats, setStats] = useState<SessionStats>({ reviewed: 0, again: 0 });
  const inputRef = useRef<HTMLInputElement>(null);
  // timeStamp of the keydown that submitted the answer — the same native event
  // bubbles on to window after React flushes the verdict, and must not also
  // confirm the suggested grade (Enter double-fire).
  const submitTs = useRef(0);
  // ensures onFinished fires at most once per mounted session
  const finishedFired = useRef(false);
  // iOS allows programmatic TTS only after one user-gesture speak — track it
  const hasPlayedManually = useRef(false);
  // This session's misses per card: the retry gap shrinks with each one (src/lib/requeue.ts).
  const misses = useRef(new Map<string, MissRecord>());
  // The frame each Muster card was first shown with this session: a retry after "Again" shows the
  // sentence it was missed on, although the miss has already moved its review count on.
  const musterFrames = useRef(new Map<string, number>());

  useEffect(() => {
    let cancelled = false;
    if (presetQueue) {
      // Pre-planned queue: states still load for grading, planning is skipped.
      void withReadRetry(() => getCardStates(), { surface: 'karten/preset-queue' }).then(
        (s) => {
          if (cancelled) return;
          setStates(s);
          setQueue([...presetQueue]);
        },
        () => {
          if (!cancelled) setLoadError(true);
        },
      );
      return () => {
        cancelled = true;
      };
    }
    // A gated queue waits for this load's cloud pull before planning (bounded —
    // src/lib/sync-status.ts), so it is not built from a store another device has moved past.
    // One deck studied directly plans at once, as it always did.
    void (gate ? whenStartupSyncSettled() : Promise.resolve())
      .then(() =>
        withReadRetry(
          () =>
            Promise.all([
              getCardStates(),
              gate ? getAttempts() : [],
              gate ? getTopicsState() : {},
              gate ? getLearningGoal() : undefined,
            ]),
          { surface: 'karten' },
        ),
      )
      .then(
        ([s, attempts, topics, goal]) => {
          if (cancelled) return;
          // Plausibility gate: this profile has graded cards before, and the read
          // says there are none — a stalled store or the wrong database. Planning
          // from that map would deal mastered cards as new; error out instead.
          if (Object.keys(s).length === 0 && hasSeenData('cards')) {
            setLoadError(true);
            return;
          }
          setStates(s);
          // Gated: the learner's daily budget, which also sizes this queue. Ungated (one deck
          // studied directly) stays unrationed, as planReview defaults it. The learner's choice
          // is a vocabulary budget: a pattern queue keeps its family's own ration (ADR 0029).
          const dailyNewCap = gate && family === 'vocab' ? getDailyNewCards() : undefined;
          setQueue(
            planReview(cards, gate, { attempts, cards: s, topics, goal }, { dailyNewCap, family })
              .queue,
          );
        },
        () => {
          if (!cancelled) setLoadError(true);
        },
      );
    return () => {
      cancelled = true;
    };
  }, [cards, gate, presetQueue, loadRound, family]);

  const card = queue?.[0];
  // 'listen' turns recognition (de-x) cards into dictation; production (x-de)
  // cards fall back to typed there — hearing the answer would spoil recall.
  const listening = !!card && card.dir === 'de-x' && inputMode === 'listen' && canTts;
  const typing = !!card && ((card.dir === 'x-de' && inputMode !== 'reveal') || listening);
  const answered = typing ? verdict !== null : revealed;
  // The direction label only where nothing else on the card says it: a German word on the front
  // is plainly German, and the typed answer's placeholder already reads "Auf Deutsch …". Listening
  // and revealing a production card leave the label as the only cue.
  const dirLabel: StringKey | null = listening
    ? 'flashcards.dirListen'
    : card?.dir === 'x-de' && !typing
      ? 'flashcards.dirToDe'
      : null;
  const suggested: Grade = verdict?.kind === 'correct' ? Rating.Good : Rating.Again;

  // Focus the answer field whenever a typed card is waiting for input.
  useEffect(() => {
    if (typing && verdict === null) inputRef.current?.focus();
  }, [typing, verdict, card?.id]);

  // Dictation auto-play for each new card — only after the learner has tapped
  // play once (iOS unlocks speechSynthesis on the first user-gesture speak).
  useEffect(() => {
    if (listening && verdict === null && card && hasPlayedManually.current) {
      speakGerman(shownAnswer(card));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id, listening, verdict === null]);

  // Keyboard grading once the back side is visible: number keys pick a grade
  // (bounded to GRADE_BUTTONS so 3/4 don't index past the array),
  // Enter confirms the suggested grade (typed mode only).
  useEffect(() => {
    if (!answered) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key >= '1' && ev.key <= String(GRADE_BUTTONS.length)) {
        ev.preventDefault();
        grade(GRADE_BUTTONS[Number(ev.key) - 1].grade);
      } else if (ev.key === 'Enter' && verdict !== null) {
        if (ev.timeStamp === submitTs.current) return;
        ev.preventDefault();
        grade(suggested);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Completion signal: fires exactly once, when the queue has emptied.
  useEffect(() => {
    if (queue !== null && queue.length === 0 && !finishedFired.current) {
      finishedFired.current = true;
      onFinished?.();
    }
  }, [queue, onFinished]);

  if (loadError) {
    return (
      <ProgressLoadError
        onRetry={() => {
          setLoadError(false);
          setLoadRound((r) => r + 1);
        }}
      />
    );
  }

  if (queue === null) {
    return <LoadingNote />;
  }

  if (!card) {
    return (
      <div className="rounded-lg border border-stone-200 bg-white p-8 text-center dark:border-stone-700 dark:bg-stone-800">
        <p className="text-2xl">🎉</p>
        <p className="mt-2 font-semibold">{pick(lang, UI.allDone)}</p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {stats.reviewed > 0
            ? `${pick(lang, UI.cardsReviewed)}: ${stats.reviewed}`
            : pick(lang, UI.noCardsDue)}
        </p>
      </div>
    );
  }

  // Nouns are shown and must be answered WITH their article ("der Apfel"); a reflexive verb
  // keyed bare is shown with its pronoun ("sich gewöhnen"). Shown, spoken and diffed against —
  // but `check()` grades against the raw key plus `accept` (checkCardAnswer).
  const answerDe = shownAnswer(card);
  // The meaning side: compact EN plus the explanation-language gloss when one
  // exists; otherwise full EN. `en · ru` today, `en · uk` where a wave authored
  // it, EN alone under 'uk' without a gloss and always under 'de'.
  // Used by the x-de front and the de-x back only; the de-x front stays the
  // German answer, and dictation keeps its behavior (the German side is the
  // hidden audio prompt, so the visible "front" after answering is the
  // meaning). Display-only: card identity never carries a gloss language.
  const meaning = cardMeaning(lang, {
    en: card.en,
    enCompact: card.enCompact,
    ru: card.ru,
    uk: card.uk,
  });
  const front = card.dir === 'de-x' && !listening ? answerDe : meaning;
  const pattern = directionFamily(card.dir) === 'pattern';

  /** The frame a Muster card shows: pinned on its first showing this session (`musterFrames`). */
  function musterFrame(c: CardDef): number {
    const pinned = musterFrames.current.get(c.id);
    if (pinned !== undefined) return pinned;
    const index = musterFrameIndex(states[c.id], c.muster?.frames.length ?? 0);
    musterFrames.current.set(c.id, index);
    return index;
  }
  const back = card.dir === 'de-x' ? meaning : answerDe;

  /** `typedVerdict` is a pattern card's verdict (Formen summary, Muster gap); other cards read
      this session's own. */
  function grade(g: Grade, typedVerdict?: AnswerVerdict) {
    if (!card) return;
    const ts = Date.now();
    let missGap = 0;
    if (g === Rating.Again) {
      const miss = recordMiss(
        misses.current.get(card.id),
        states[card.id],
        typedVerdict ?? (typing ? verdict : null),
      );
      misses.current.set(card.id, miss);
      missGap = miss.gap;
    }
    const nextState = gradeCard(states[card.id], g, new Date(ts));
    // Optimistic: every visible state update lands synchronously, before the
    // persisted write is even awaited — a stalled IndexedDB write must not make
    // the button read as dead. The DISPLAY state comes from the mount-time map;
    // the PERSISTED state is computed inside `gradeCardDurably`'s atomic RMW
    // against whatever is in the store at commit time, so a cloud merge that
    // landed mid-session is graded on top of, never overwritten from here. The
    // write is journaled before it starts: a stall keeps the op in the journal,
    // PersistenceAlert goes loud, and the next launch replays it.
    setStates((s) => ({ ...s, [card.id]: nextState }));
    setStats((st) => ({
      reviewed: st.reviewed + 1,
      again: st.again + (g === Rating.Again ? 1 : 0),
    }));
    setQueue((q) => {
      if (!q) return q;
      const rest = q.slice(1);
      // "Again" re-enters the session after a gap that depends on how nearly the word was
      // known and how often it has been missed today (src/lib/requeue.ts has the rationale).
      return g === Rating.Again ? requeueAfter(rest, card, missGap) : rest;
    });
    setRevealed(false);
    setTyped('');
    setVerdict(null);
    void gradeCardDurably(card.id, g, ts).then((written) => {
      // Adopt the state actually written (it may sit on top of a merged, newer
      // card) so a same-session regrade builds on truth. null = stalled: the
      // journal keeps the op and the alert is already loud.
      if (written) setStates((s) => ({ ...s, [card.id]: written }));
    });
  }

  function switchMode(mode: CardInputMode) {
    if (mode === inputMode) return;
    setCardInputMode(mode);
    setInputMode(mode);
    setRevealed(false);
    setTyped('');
    setVerdict(null);
  }

  function check() {
    if (!card) return;
    setVerdict(checkCardAnswer(typed, card));
  }

  function insertChar(ch: string) {
    const el = inputRef.current;
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    setTyped(el.value.slice(0, start) + ch + el.value.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + 1, start + 1);
    });
  }

  const givenNorm = normalizeTyped(typed);
  const hint = verdict ? verdictHint(verdict, answerDe, givenNorm) : null;

  // Back side only: on an x-de card, and on a de-x card in dictation mode, the
  // Lautschrift on the front would give the answer away.
  const backDetails = (
    <>
      {(card.ipa || card.deDetail) && (
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {card.ipa && (
            <span translate="no" className="mr-2">
              [{card.ipa}]
            </span>
          )}
          {card.deDetail && <span lang="de">{card.deDetail}</span>}
        </p>
      )}
      <p lang="de" className="mt-4 text-sm italic text-stone-600 dark:text-stone-300">
        {card.exampleDe}
        <SpeakerButton text={card.exampleDe} className="ml-1 not-italic text-stone-400" />
      </p>
      <p className="mt-1 text-xs text-stone-400">
        {pick(lang, { en: card.exampleEn, ru: card.exampleRu, uk: card.exampleUk })}
      </p>
      {/* The usage note — how the word is actually constructed (reflexive
          pronoun, fixed chunk, position). Answer side only: on the question
          side it would hand over the target, which is exactly the defect this
          field exists to remove (see CardDef.note). */}
      {card.note && (
        <p className="mt-3 text-left text-xs text-stone-500 dark:text-stone-400">
          {pick(lang, card.note)}
        </p>
      )}
      {card.context?.length ? (
        <div className="mt-4 space-y-2 border-t border-stone-200 pt-3 text-left dark:border-stone-700">
          {card.context.slice(0, 2).map((context, index) => (
            <div key={`${context.type}-${index}`} className="text-sm">
              <span className="mr-2 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-stone-500 dark:bg-stone-700 dark:text-stone-300">
                {context.type}
              </span>
              <strong lang="de">{context.de}</strong>
              {/* Destructured, never pick(lang, context): the context record's `de`
              key is the related German word itself, and under ExplainLang 'de'
              pick() would show it as its own gloss (same trap as reading
              glosses). The German explanation half travels as explanationDe. */}
              <span className="ml-2 text-stone-500 dark:text-stone-400">
                {pick(lang, {
                  en: context.en,
                  ru: context.ru,
                  uk: context.uk,
                  de: context.explanationDe,
                })}
              </span>
              {context.exampleDe && (
                <p lang="de" className="mt-1 text-xs italic text-stone-500">
                  {context.exampleDe} —{' '}
                  {pick(lang, {
                    en: context.exampleEn ?? '',
                    ru: context.exampleRu ?? '',
                    uk: context.exampleUk,
                  })}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );

  // Sticky on phones: a long card back — example, translations, note —
  // pushed this row below the fold, where Safari's bottom bar covered it; the
  // learner who had just answered could not see how to proceed. Sticky beats
  // scroll-into-view because it also holds when the back is taller than one
  // viewport. Static again at sm:, where the fold was never the problem.
  // "Report a mistake" on the back, under the grade buttons. Keyed per showing, so a card that
  // returns after "Again" opens a fresh control; it types into its own field, which never reaches
  // the grading hotkeys above, and it grades nothing.
  const reportCard = (
    <ReportMistake
      key={`${card.id}:${stats.reviewed}`}
      className="mt-4"
      target={{ kind: 'card', id: card.id }}
      given={typing && verdict ? typed : undefined}
    />
  );

  const gradeButtons = (withSuggestion: boolean) => (
    <div className="sticky bottom-0 z-10 mt-6 bg-white/95 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-sm dark:bg-stone-800/95 sm:static sm:z-auto sm:bg-transparent sm:pb-0 sm:pt-0 sm:backdrop-blur-none">
      <div className="flex flex-wrap justify-center gap-2">
        {GRADE_BUTTONS.map(({ grade: g, label, cls }) => (
          <button
            key={g}
            type="button"
            onClick={() => grade(g)}
            className={`min-h-11 rounded-md px-3 py-2 text-sm font-semibold text-white sm:min-h-0 sm:px-4 ${cls} ${
              withSuggestion && g === suggested
                ? 'ring-2 ring-stone-900 ring-offset-2 ring-offset-white dark:ring-stone-100 dark:ring-offset-stone-800'
                : ''
            }`}
          >
            {t(label, uiLang)}
          </button>
        ))}
      </div>
      {withSuggestion && (
        <p className="mt-3 text-[11px] text-stone-400">
          ↵ {suggested === Rating.Good ? t('grade.good', uiLang) : t('grade.again', uiLang)} · 1–2
        </p>
      )}
    </div>
  );

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        {/* The three modes explain themselves; the group's label is for assistive tech only.
            A pattern card is always typed, so the switch would change nothing there. */}
        <div
          role="group"
          aria-label={t('flashcards.input', uiLang)}
          aria-hidden={pattern || undefined}
          className={`flex items-center gap-1 text-xs ${pattern ? 'invisible' : ''}`}
        >
          {(
            [
              ['typed', 'flashcards.modeTyped'],
              ['reveal', 'flashcards.modeReveal'],
              ['listen', 'flashcards.modeListen'],
            ] as Array<[CardInputMode, StringKey]>
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => switchMode(mode)}
              disabled={mode === 'listen' && !canTts}
              title={
                mode === 'listen' && !canTts ? t('flashcards.ttsUnavailable', uiLang) : undefined
              }
              className={`rounded px-2 py-1.5 font-medium disabled:cursor-not-allowed disabled:opacity-40 sm:py-0.5 ${
                inputMode === mode
                  ? 'bg-stone-800 text-white dark:bg-stone-200 dark:text-stone-900'
                  : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
              }`}
            >
              {t(label, uiLang)}
            </button>
          ))}
        </div>
        <p className="text-xs text-stone-400">
          {pick(lang, UI.remaining)}: {queue.length}
        </p>
      </div>
      {/* A Formen or Muster card (a pattern-family queue) brings its own typed parts; it grades through
          the same `grade()` — FSRS write, retry rule, stats — as every other card. Keyed per
          showing, so a card that returns after "Again" starts empty. */}
      {card.dir === 'formen' ? (
        <FormenCard key={`${card.id}:${stats.reviewed}`} card={card} onGrade={grade} />
      ) : card.dir === 'muster' && card.muster ? (
        <MusterCard
          key={`${card.id}:${stats.reviewed}`}
          card={card}
          frameIndex={musterFrame(card)}
          onGrade={grade}
        />
      ) : (
        <div className="rounded-lg border border-stone-200 bg-white p-3 dark:border-stone-700 dark:bg-stone-800 sm:p-8">
          {dirLabel && (
            <p className="text-center text-xs uppercase tracking-wide text-stone-400">
              {t(dirLabel, uiLang)}
            </p>
          )}
          {listening && verdict === null ? (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  hasPlayedManually.current = true;
                  speakGerman(answerDe);
                }}
                className="min-h-11 rounded-md bg-stone-800 px-5 py-2 font-semibold text-white hover:bg-stone-700 sm:min-h-0 dark:bg-stone-200 dark:text-stone-900 dark:hover:bg-stone-300"
              >
                {t('action.play', uiLang)}
              </button>
              <button
                type="button"
                onClick={() => {
                  hasPlayedManually.current = true;
                  speakGerman(answerDe, { rate: SLOW_RATE });
                }}
                className="min-h-11 rounded-md border border-stone-300 px-4 py-2 text-sm font-semibold hover:border-amber-500 sm:min-h-0 dark:border-stone-600"
              >
                {t('action.playSlow', uiLang)}
              </button>
            </div>
          ) : (
            <p
              lang={card.dir === 'de-x' && !listening ? 'de' : undefined}
              className={`${dirLabel ? 'mt-3 sm:mt-4' : ''} text-center text-xl font-bold sm:text-3xl`}
            >
              {front}
              {card.dir === 'de-x' && !listening && (
                <SpeakerButton text={answerDe} className="ml-2 text-stone-400" />
              )}
            </p>
          )}

          {typing ? (
            verdict === null ? (
              <div className="mt-4 sm:mt-8">
                <div className="flex gap-2">
                  <input
                    ref={inputRef}
                    lang="de"
                    type="text"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        submitTs.current = e.timeStamp;
                        check();
                      }
                    }}
                    autoCapitalize="off"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={t('flashcards.typePlaceholder', uiLang)}
                    className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-center text-lg text-stone-900 outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 dark:border-stone-600 dark:bg-stone-900 dark:text-stone-100"
                  />
                  <button
                    type="button"
                    onClick={check}
                    className="shrink-0 rounded-md bg-stone-800 px-4 py-2 font-semibold text-white hover:bg-stone-700 dark:bg-stone-200 dark:text-stone-900 dark:hover:bg-stone-300"
                  >
                    {t('action.check', uiLang)}
                  </button>
                </div>
                {/* flex-wrap, not flex: the bar carries eight keys since Ä/Ö/Ü and
                  é were added, and 8×w-10 + 7×gap-2 is 376px — wider than the
                  card at a 320–375px viewport. Without wrapping the last keys
                  clip off, which is the very defect the extra keys fixed. */}
                <div className="mt-2 flex flex-wrap justify-center gap-1.5 sm:gap-2">
                  {GERMAN_INPUT_KEYS.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      lang="de"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insertChar(ch)}
                      className="min-h-10 w-10 rounded-md border border-stone-300 py-1 text-sm font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-600 dark:text-stone-200 dark:hover:bg-stone-700 sm:min-h-0 sm:w-9"
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-6 border-t border-stone-200 pt-6 text-center dark:border-stone-700">
                <p
                  className={`text-sm font-semibold ${
                    verdict.kind === 'correct'
                      ? 'text-green-600 dark:text-green-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {verdict.kind === 'correct'
                    ? t('flashcards.typedCorrect', uiLang)
                    : t('flashcards.typedWrong', uiLang)}
                </p>
                <p lang="de" className="mt-2 text-2xl font-semibold">
                  {verdict.kind === 'correct'
                    ? answerDe
                    : diffExpected(answerDe, givenNorm).map((seg, i) =>
                        seg.miss ? (
                          <mark
                            key={i}
                            className="rounded bg-red-100 px-0.5 text-red-700 dark:bg-red-900/50 dark:text-red-300"
                          >
                            {seg.text}
                          </mark>
                        ) : (
                          <span key={i}>{seg.text}</span>
                        ),
                      )}
                  <SpeakerButton text={answerDe} className="ml-1 text-stone-400" />
                </p>
                {verdict.kind !== 'correct' && givenNorm !== '' && (
                  <p className="mt-1 text-sm text-stone-400">
                    {t('flashcards.yourInput', uiLang)}{' '}
                    <span lang="de" className="line-through">
                      {givenNorm}
                    </span>
                  </p>
                )}
                {hint && (
                  <p
                    lang="de"
                    className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-400"
                  >
                    {hint}
                  </p>
                )}
                {backDetails}
                {gradeButtons(true)}
                {reportCard}
              </div>
            )
          ) : revealed ? (
            <div className="mt-6 border-t border-stone-200 pt-6 text-center dark:border-stone-700">
              <p lang={card.dir === 'x-de' ? 'de' : undefined} className="text-2xl font-semibold">
                {back}
                {card.dir === 'x-de' && (
                  <SpeakerButton text={answerDe} className="ml-1 text-stone-400" />
                )}
              </p>
              {backDetails}
              {gradeButtons(false)}
              {reportCard}
            </div>
          ) : (
            <div className="mt-8 text-center">
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="rounded-md bg-stone-800 px-6 py-2 font-semibold text-white hover:bg-stone-700 dark:bg-stone-200 dark:text-stone-900 dark:hover:bg-stone-300"
              >
                {pick(lang, UI.reveal)}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
