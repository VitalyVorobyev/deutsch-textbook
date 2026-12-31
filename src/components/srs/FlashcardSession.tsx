import { useEffect, useRef, useState } from 'react';
import {
  Rating,
  gradeCard,
  musterFrameIndex,
  type CardDef,
  type CardFamily,
  type Grade,
  relationLabelKey,
} from '../../lib/srs';
import type { ReviewGate } from '../../lib/decks';
import { planCardRun } from '../../lib/karten';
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
import { cardMeaning, getDailyNewCardsFor, pick, retireCardInputMode } from '../../lib/prefs';
import { cardPresentation } from '../../lib/card-presentation';
import { WORD_ANCHOR, withBase } from '../../lib/url';
import { t, type StringKey } from '../../lib/strings';
import { fetchCorpus } from '../../lib/corpus-client';
import { nearSynonym } from '../../lib/near-synonyms';
import {
  alsoCorrect,
  checkCardAnswer,
  diffExpected,
  GERMAN_INPUT_KEYS,
  normalizeTyped,
  shownAnswer,
  type AnswerVerdict,
} from '../../lib/typing';
import SpeakerButton from '../SpeakerButton';
import LoadingNote from '../LoadingNote';
import ReportMistake from '../ReportMistake';
import FormenCard from './FormenCard';
import MusterCard from './MusterCard';
import { whenStartupSyncSettled } from '../../lib/sync-status';
import { useExplainLang, useUiLang } from '../hooks';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  allDone: {
    en: 'All done for now!',
    ru: 'На сегодня всё!',
    uk: 'На сьогодні все!',
    de: 'Für jetzt ist alles geschafft!',
  },
  cardsReviewed: {
    en: 'Cards reviewed',
    ru: 'Карточек повторено',
    uk: 'Повторено карток',
    de: 'Wiederholte Karten',
  },
  noCardsDue: {
    en: 'No cards due for review.',
    ru: 'Нет карточек к повторению.',
    uk: 'Немає карток до повторення.',
    de: 'Keine Karten fällig.',
  },
  remaining: { en: 'Remaining', ru: 'Осталось', uk: 'Залишилося', de: 'Noch übrig' },
  nearSynonym: {
    de: '„{word}“ hat eine ähnliche Übersetzung, aber hier ist ein anderes Wort gesucht.',
    en: '“{word}” has a similar translation, but this card asks for a different word.',
    ru: '«{word}» переводится похоже, но здесь нужно другое слово.',
    uk: '«{word}» перекладається схоже, але тут потрібне інше слово.',
  },
  reveal: { en: 'Reveal', ru: 'Показать', uk: 'Показати', de: 'Antwort zeigen' },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

interface Props {
  /** the cards this session plans from; with a `queue`, every card the page has. A typed word is
      looked up here when it is wrong for its own card (`nearSynonym`) */
  cards: CardDef[];
  /** the shared cards file (`corpusUrl('cards')`), for a page whose `cards` are one deck: fetched
      at the first keystroke, for that lookup alone */
  allCardsUrl?: string;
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
  /** a run started from the Karten page links back to it (base-relative path); the daily
      session, which carries on by itself, passes nothing */
  backHref?: string;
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
  allCardsUrl,
  gate,
  queue: presetQueue,
  onFinished,
  family = 'vocab',
  backHref,
}: Props) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const [queue, setQueue] = useState<CardDef[] | null>(null);
  const [states, setStates] = useState<CardStates>({});
  const [loadError, setLoadError] = useState(false);
  const [loadRound, setLoadRound] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [typed, setTyped] = useState('');
  const [verdict, setVerdict] = useState<AnswerVerdict | null>(null);
  // The near-synonym typed last on this showing; the card stays open and nothing is graded.
  const [near, setNear] = useState<string | null>(null);
  const allCards = useRef<CardDef[] | null>(null);
  const [stats, setStats] = useState<SessionStats>({ reviewed: 0, again: 0 });
  const inputRef = useRef<HTMLInputElement>(null);
  // timeStamp of the keydown that submitted the answer — the same native event
  // bubbles on to window after React flushes the verdict, and must not also
  // confirm the suggested grade (Enter double-fire).
  const submitTs = useRef(0);
  // ensures onFinished fires at most once per mounted session
  const finishedFired = useRef(false);
  // This session's misses per card: the retry gap shrinks with each one (src/lib/requeue.ts).
  const misses = useRef(new Map<string, MissRecord>());
  // The frame each Muster card was first shown with this session: a retry after "Again" shows the
  // sentence it was missed on, although the miss has already moved its review count on.
  const musterFrames = useRef(new Map<string, number>());

  // The input-mode choice this replaced is stored state that means nothing now.
  useEffect(() => retireCardInputMode(localStorage), []);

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
          // Gated: the learner's daily budget for this family, which also sizes this queue.
          // Ungated (one deck studied directly) stays unrationed (`planCardRun`).
          setQueue(
            planCardRun(
              cards,
              gate,
              { attempts, cards: s, topics, goal },
              { family, dailyNewCap: getDailyNewCardsFor(family) },
            ).queue,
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
  // Production (x-de) cards are typed; recognition (de-x) cards are read and self-graded
  // (src/lib/card-presentation.ts).
  const typing = card ? cardPresentation(card) === 'typed' : false;
  const answered = typing ? verdict !== null : revealed;
  const suggested: Grade = verdict?.kind === 'correct' ? Rating.Good : Rating.Again;

  // A deck page opened at one word: the focus is on that word's row (VocabWordTable), and the
  // first card must not take it away.
  const openedAtWord = useRef(window.location.hash.startsWith(`#${WORD_ANCHOR}`));

  // Focus the answer field whenever a typed card is waiting for input.
  const cardId = card?.id;
  useEffect(() => {
    if (cardId === undefined) return;
    const leaveFocus = openedAtWord.current;
    openedAtWord.current = false;
    if (typing && verdict === null && !leaveFocus) inputRef.current?.focus();
  }, [typing, verdict, cardId]);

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
        {backHref && (
          <a
            href={withBase(backHref)}
            className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-amber-700 hover:underline sm:min-h-0 dark:text-amber-400"
          >
            ← {t('ueben.tabKarten', uiLang)}
          </a>
        )}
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
  // Used by the x-de front and the de-x back only; the de-x front is the
  // German answer. Display-only: card identity never carries a gloss language.
  const meaning = cardMeaning(lang, {
    en: card.en,
    enCompact: card.enCompact,
    ru: card.ru,
    uk: card.uk,
  });
  const front = card.dir === 'de-x' ? answerDe : meaning;
  // The way back to the Karten page, on a run started there; the daily session passes no href.
  const backLink = backHref ? (
    <a
      href={withBase(backHref)}
      className="-my-2 inline-flex min-h-11 items-center text-xs font-medium text-stone-500 hover:text-amber-700 sm:min-h-0 dark:text-stone-400 dark:hover:text-amber-400"
    >
      ← {t('ueben.tabKarten', uiLang)}
    </a>
  ) : null;

  /** The frame a Muster card shows: pinned on its first showing this session (`musterFrames`). */
  function musterFrame(c: CardDef): number {
    const pinned = musterFrames.current.get(c.id);
    if (pinned !== undefined) return pinned;
    const index = musterFrameIndex(states[c.id], c.muster?.frames.length ?? 0);
    musterFrames.current.set(c.id, index);
    return index;
  }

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
    setNear(null);
    void gradeCardDurably(card.id, g, ts).then((written) => {
      // Adopt the state actually written (it may sit on top of a merged, newer
      // card) so a same-session regrade builds on truth. null = stalled: the
      // journal keeps the op and the alert is already loud.
      if (written) setStates((s) => ({ ...s, [card.id]: written }));
    });
  }

  function check() {
    if (!card) return;
    const result = checkCardAnswer(typed, card);
    if (result.kind === 'wrong' && nearSynonym(typed, card, allCards.current ?? cards, lang)) {
      // The text stays, selected: typing replaces it, and another Enter asks the same again. An
      // emptied field would turn that Enter into giving up.
      setNear(normalizeTyped(typed));
      inputRef.current?.focus();
      inputRef.current?.select();
      return;
    }
    setNear(null);
    setVerdict(result);
  }

  function type(value: string) {
    setTyped(value);
    if (!allCardsUrl || allCards.current) return;
    // Until it arrives, and if it never does, the lookup has the deck's own cards.
    fetchCorpus<CardDef[]>(allCardsUrl).then(
      (all) => {
        allCards.current = all;
      },
      () => {},
    );
  }

  function insertChar(ch: string) {
    const el = inputRef.current;
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    type(el.value.slice(0, start) + ch + el.value.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + 1, start + 1);
    });
  }

  const givenNorm = normalizeTyped(typed);
  const hint = verdict ? verdictHint(verdict, answerDe, givenNorm) : null;
  const alternates = alsoCorrect(card);
  const [beforeNear, afterNear] = pick(lang, UI.nearSynonym).split('{word}');

  // Back side only: on an x-de card the Lautschrift on the front would give the answer away.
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
                {t(relationLabelKey(context.type, context.basis), uiLang)}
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
      <div className="mb-2 flex min-h-6 items-center justify-between gap-2">
        {backLink ?? <span />}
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
          <p
            lang={card.dir === 'de-x' ? 'de' : undefined}
            className="text-center text-xl font-bold sm:text-3xl"
          >
            {front}
            {card.dir === 'de-x' && (
              <SpeakerButton text={answerDe} className="ml-2 text-stone-400" />
            )}
          </p>

          {typing && verdict === null && (
            <div className="mt-4 sm:mt-8">
              <div className="flex gap-2">
                <input
                  ref={inputRef}
                  lang="de"
                  type="text"
                  value={typed}
                  onChange={(e) => type(e.target.value)}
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
                    className="min-h-11 w-11 rounded-md sm:min-h-10 sm:w-10 border border-stone-300 py-1 text-sm font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-600 dark:text-stone-200 dark:hover:bg-stone-700 sm:min-h-0 sm:w-9"
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!answered && !typing && (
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
          <div
            className={
              answered
                ? 'mt-6 border-t border-stone-200 pt-6 text-center dark:border-stone-700'
                : undefined
            }
          >
            {/* Mounted with the question: a live region that arrives with its text is not
                announced. It says the verdict and the answer; the rest is read on request. */}
            <div role="status">
              {near !== null && (
                <p className="mt-4 text-center text-sm font-medium text-amber-700 dark:text-amber-400">
                  {beforeNear}
                  <span lang="de">{near}</span>
                  {afterNear}
                </p>
              )}
              {typing && verdict && (
                <>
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
                </>
              )}
              {/* A read recognition card: the meaning, recalled before the reveal and self-graded. */}
              {!typing && revealed && <p className="text-2xl font-semibold">{meaning}</p>}
            </div>
            {typing && verdict && (
              <>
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
                {alternates.length > 0 && (
                  <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
                    {t('flashcards.alsoCorrect', uiLang)}{' '}
                    <span lang="de">{alternates.join(' · ')}</span>
                  </p>
                )}
              </>
            )}
            {answered && (
              <>
                {backDetails}
                {gradeButtons(typing)}
                {reportCard}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
