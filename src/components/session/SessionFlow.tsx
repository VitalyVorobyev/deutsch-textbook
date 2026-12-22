import { logSessionDurably } from '../../lib/write-journal';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CardDef } from '../../lib/srs';
import type { ReviewPlanResult } from '../../lib/decks';
import {
  nextStep,
  planPatternStep,
  planVocabStep,
  sessionSteps,
  stepBefore,
  type SessionStep,
} from '../../lib/session-steps';
import {
  getAttempts,
  getCardStates,
  getLearningGoal,
  getTopicsState,
  localDateString,
  sessionDoneToday,
  withReadRetry,
} from '../../lib/store';
import { hasSeenData } from '../../lib/write-journal';
import ProgressLoadError from '../ProgressLoadError';
import LoadingNote from '../LoadingNote';
import { whenStartupSyncSettled } from '../../lib/sync-status';
import { familiesWithinReach, reachedLevel, type LevelDoor } from '../../lib/level-gate';
import { clearResume, loadResume, saveResume } from '../../lib/resume';
import { withBase } from '../../lib/url';
import type { TopicNode } from '../../lib/mastery';
import {
  dueProbes,
  probeFailuresOn,
  probeFamilies,
  sessionProbeCap,
  type DueProbe,
  type ProbeFailureToday,
} from '../../lib/probes';
import { remediationSetFor } from '../../lib/training';
import { getDailyNewCards, getDailyNewPatternCards, pick } from '../../lib/prefs';
import { t, type StringKey } from '../../lib/strings';
import { useExplainLang, useUiLang } from '../hooks';
import FlashcardSession from '../srs/FlashcardSession';
import MixedTraining, { type TrainingSet } from '../training/MixedTraining';
import NextTopic from '../today/NextTopic';
import ProbeStep from './ProbeStep';

interface Props {
  cards: CardDef[];
  sets: TrainingSet[];
  /** topic ids in recommended-path order (getCurriculum().spine) */
  spine: string[];
  nodes: TopicNode[];
  /** deck id → CEFR level, for gating fresh cards of decks no topic owns */
  deckLevels: Record<string, string>;
  /** every level checkpoint, for the level gate (src/lib/level-gate.ts) */
  doors: readonly LevelDoor[];
}

/** exercise items in step 2 */
const TRAINING_COUNT = 8;

/**
 * Step 0 is the delayed probe check and step 4 the pattern cards (Formen & Muster), and each
 * exists only on days it has something to serve — which is why steps keep fixed ids rather than
 * the visible list being renumbered: a saved resume point from earlier today must keep meaning
 * the same step.
 * The order is `STEP_ORDER` (src/lib/session-steps.ts): 0 → 1 → 4 → 2 → 3.
 */
type Step = SessionStep;

const STEP_LABELS: Record<Step, StringKey> = {
  0: 'session.stepProbes',
  1: 'session.stepReview',
  4: 'session.stepPattern',
  2: 'session.stepTraining',
  3: 'session.stepLearn',
};

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  skipped: { en: 'skipped', ru: 'пропущено', uk: 'пропущено', de: 'übersprungen' },
  doneTodayHint: {
    en: "Today's session is already done. Want to run another one anyway?",
    ru: 'Сессия на сегодня уже завершена. Хотите пройти ещё одну?',
    uk: 'Сесію на сьогодні вже завершено. Хочете пройти ще одну?',
    de: 'Die Session für heute ist schon erledigt. Möchtest du trotzdem noch eine machen?',
  },
  learnHint: {
    en: "Read the article and try the exercises on its page — that's your learning step for today.",
    ru: 'Прочитайте статью и выполните упражнения на её странице — это ваш учебный шаг на сегодня.',
    uk: 'Прочитайте статтю й виконайте вправи на її сторінці — це ваш навчальний крок на сьогодні.',
    de: 'Lies den Artikel und mach die Übungen auf seiner Seite — das ist heute dein Lernschritt.',
  },
  summary: {
    en: 'Session summary',
    ru: 'Итог сессии',
    uk: 'Підсумок сесії',
    de: 'Zusammenfassung',
  },
  delayedChecks: {
    en: 'Delayed checks',
    ru: 'Проверок через время',
    uk: 'Відкладених перевірок',
    de: 'Abstandsproben',
  },
  cardsReviewed: {
    en: 'Cards reviewed',
    ru: 'Карточек повторено',
    uk: 'Повторено карток',
    de: 'Wiederholte Karten',
  },
  patternReviewed: {
    en: 'Form and pattern cards reviewed',
    ru: 'Карточек на формы и конструкции повторено',
    uk: 'Повторено карток на форми й конструкції',
    de: 'Wiederholte Karten zu Formen & Mustern',
  },
  itemsAnswered: {
    en: 'Exercise items answered',
    ru: 'Упражнений отвечено',
    uk: 'Виконано вправ',
    de: 'Beantwortete Aufgaben',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

const RESUME_SURFACE = 'session';

/**
 * The session's store reads, one per effect: `start` (done today? any probe due?), `plan` (the two
 * card queues) and `failures` (today's missed probes, step 3). A failure is kept per read, so one
 * read landing never clears another's error and a retry reruns exactly the reads that failed.
 */
type SessionRead = 'start' | 'plan' | 'failures';

interface SessionResume {
  step: Step;
  reviewedCount: number | null;
  /**
   * Whether today's probes have already been answered or waved through.
   *
   * This cannot be inferred from `step`, because step 1 is both "past the probes" and
   * the default starting point — so a session opened before a probe fell due would save
   * step 1, and every later visit that day would read it as "already done" and silently
   * drop the probe. The flag says which of the two it was.
   */
  probesDone?: boolean;
  /** cards done in the pattern step (null = not reached or skipped) */
  patternCount?: number | null;
  /** the same count under its former name, in a resume point saved earlier today; read, never written */
  formenCount?: number | null;
}

export default function SessionFlow({ cards, sets, spine, nodes, deckLevels, doors }: Props) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  // a reload mid-session (mobile tab discard, opening a topic page) returns
  // to the saved lesson point; step 3 is never saved — by then the session is
  // already logged and the "done today" gate takes over
  const [initial] = useState<SessionResume | null>(() => {
    const saved = loadResume<SessionResume>(RESUME_SURFACE);
    return saved && [0, 1, 2, 4].includes(saved.step) ? saved : null;
  });
  const [step, setStep] = useState<Step>(initial?.step ?? 1);
  // null = still deciding whether any probe is due; [] = none, so step 0 does not exist today
  const [due, setDue] = useState<DueProbe[] | null>(null);
  // what step 0 may serve: the session cap minus what today's budget already spent
  const [probeCap, setProbeCap] = useState(0);
  const [probedCount, setProbedCount] = useState<number | null>(null);
  const [probesDone, setProbesDone] = useState(initial?.probesDone ?? false);
  // null = not loaded yet; the remediation card (step 3) waits for this rather than
  // ever guessing from what step 0 just did — see the effect below.
  const [failedToday, setFailedToday] = useState<ProbeFailureToday[] | null>(null);
  const [plan, setPlan] = useState<ReviewPlanResult | null>(null);
  const [reviewDone, setReviewDone] = useState(false);
  // The pattern step's queue (pattern family), planned with step 1's from the same read; while
  // null the session is still loading, and an empty one means the step does not exist today.
  const [patternPlan, setPatternPlan] = useState<ReviewPlanResult | null>(null);
  const [patternDone, setPatternDone] = useState(false);
  const [patternCount, setPatternCount] = useState<number | null>(
    initial?.patternCount ?? initial?.formenCount ?? null,
  );
  // summary counters: null = step was skipped
  const [reviewedCount, setReviewedCount] = useState<number | null>(initial?.reviewedCount ?? null);
  const [trainedCount, setTrainedCount] = useState<number | null>(null);
  // null = still loading the session log (read together with the due probes)
  const [doneToday, setDoneToday] = useState<boolean | null>(null);
  const [trainingEmpty, setTrainingEmpty] = useState(false);
  const [repeatAnyway, setRepeatAnyway] = useState(false);
  // Bumping a read's round reruns it: after a failure, and `plan` also when the learner opts
  // into reviewing the cards the cap left out.
  const [rounds, setRounds] = useState<Record<SessionRead, number>>({
    start: 0,
    plan: 0,
    failures: 0,
  });
  const [failedReads, setFailedReads] = useState<readonly SessionRead[]>([]);

  const readFailed = useCallback((read: SessionRead) => {
    setFailedReads((failed) => (failed.includes(read) ? failed : [...failed, read]));
  }, []);

  function rerun(reads: readonly SessionRead[]) {
    setRounds((r) => {
      const next = { ...r };
      for (const read of reads) next[read] += 1;
      return next;
    });
    setFailedReads((failed) => failed.filter((read) => !reads.includes(read)));
  }

  // Which probes came due. Probe scheduling is derived entirely from the attempt log
  // (see src/lib/probes.ts), so there is no separate state to load or keep in sync.
  const families = useMemo(() => probeFamilies(sets), [sets]);
  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const setsBySetId = useMemo(() => new Map(sets.map((s) => [s.setId, s])), [sets]);

  // Every failed-today probe, re-derived from the log the moment step 3 renders —
  // never from `probedCount`/step-0 component state, so a family that failed in an
  // earlier visit today (or the one just taken) shows up the same way either way, and
  // a reload lands on the same card (docs/adrs/0003-the-evidence-model.md).
  useEffect(() => {
    if (step !== 3) return;
    let cancelled = false;
    void withReadRetry(() => getAttempts(), { surface: 'session/probe-failures' }).then(
      (attempts) => {
        if (!cancelled) setFailedToday(probeFailuresOn(families, attempts));
      },
      () => {
        if (!cancelled) readFailed('failures');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [step, families, rounds.failures, readFailed]);

  /** The topic's own sets, in the atlas's authored `exercises:` order — the order
      `remediationSetFor`'s tie-break relies on (src/lib/training.ts). */
  function orderedSetsForTopic(topicId: string): TrainingSet[] {
    const node = nodeById.get(topicId);
    if (!node) return [];
    return node.exerciseSets.flatMap((id) => {
      const s = setsBySetId.get(id);
      return s ? [s] : [];
    });
  }

  // This read and the plan's below wait for this load's cloud pull first (bounded —
  // sync-status.ts): a session planned from the local store before another device's work merged
  // in deals cards already reviewed there and spends the day's new-card budget a second time.
  useEffect(() => {
    let cancelled = false;
    // Probe state is derived from the attempt log and nowhere else, so a stalled read
    // here does not "show no probes" — it silently skips a delayed check that was due.
    void whenStartupSyncSettled()
      .then(() =>
        withReadRetry(
          () =>
            Promise.all([
              getAttempts(),
              getCardStates(),
              getTopicsState(),
              getLearningGoal(),
              sessionDoneToday(),
            ]),
          { surface: 'session/start' },
        ),
      )
      .then(
        ([attempts, cards, topics, goal, done]) => {
          if (cancelled) return;
          // A profile with a history that reads back empty is a stalled store. Taken as a fresh
          // learner it would owe no probe and have no session today.
          if (
            attempts.length === 0 &&
            Object.keys(cards).length === 0 &&
            (hasSeenData('cards') || hasSeenData('attempts'))
          ) {
            readFailed('start');
            return;
          }
          setDoneToday(done);
          // A probe above the reached level waits with its level (src/lib/level-gate.ts).
          const reached = reachedLevel({ spine, nodes, doors, goal }, { attempts, cards, topics });
          const owed = dueProbes(familiesWithinReach(families, nodes, reached), attempts);
          // The daily ceiling holds across surfaces: a catch-up run earlier today shrinks
          // what this session's step 0 may serve, possibly to zero (sessionProbeCap).
          const cap = sessionProbeCap(families, attempts);
          setDue(owed);
          setProbeCap(cap);
          // A due probe opens the session, unless the learner already dealt with it today.
          // `owed` is itself the record of that: answering a probe logs an attempt, which
          // advances its stage, so it stops being due. The flag only covers a deliberate skip.
          if (owed.length > 0 && cap > 0) {
            if (!probesDone) setStep(0);
          } else {
            // a resume saved at step 0 earlier today may point at a step that no longer
            // exists (probes all taken, or the budget spent by a catch-up run in between)
            setStep((s) => (s === 0 ? 1 : s));
          }
        },
        () => {
          if (!cancelled) readFailed('start');
        },
      );
    return () => {
      cancelled = true;
    };
    // probesDone is read once, at the moment the lookup lands — re-running on a later
    // skip would just re-answer the same question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [families, spine, nodes, doors, rounds.start]);

  // Plan step 1: most-overdue due cards first (capped), new cards only when
  // little is due — and only from eligible decks (`planVocabStep`, src/lib/session-steps.ts).
  // Each card step is sized by its family's daily budget (`stepCards`).
  useEffect(() => {
    let cancelled = false;
    void whenStartupSyncSettled()
      .then(() =>
        withReadRetry(
          () => Promise.all([getCardStates(), getAttempts(), getTopicsState(), getLearningGoal()]),
          { surface: 'session' },
        ),
      )
      .then(
        ([states, attempts, topics, goal]) => {
          if (cancelled) return;
          // Plausibility gate: a profile that has graded cards before and reads back
          // zero of them is a stalled store, not a fresh learner. Planning from that
          // map would deal mastered cards as new (and a graded redo would overwrite
          // real FSRS state) — render the error state instead.
          if (Object.keys(states).length === 0 && hasSeenData('cards')) {
            readFailed('plan');
            return;
          }
          const gate = { spine, nodes, deckLevels, doors };
          const ctx = { attempts, cards: states, topics, goal };
          setPlan(planVocabStep(cards, gate, ctx, getDailyNewCards()));
          // Its own family and ration (ADR 0029). A word whose production card step 1 grades
          // for the first time joins the pattern pool on a later plan, not in this session.
          setPatternPlan(planPatternStep(cards, gate, ctx, getDailyNewPatternCards()));
        },
        () => {
          if (!cancelled) readFailed('plan');
        },
      );
    return () => {
      cancelled = true;
    };
  }, [cards, spine, nodes, deckLevels, doors, rounds.plan, readFailed]);

  // Step 0 exists only on days a probe is actually due — and today's budget allows one; the
  // The pattern step only on days its queue holds a card.
  const steps: Step[] = sessionSteps({
    probes: due !== null && due.length > 0 && probeCap > 0,
    patternCards: patternPlan?.total ?? 0,
  });
  const afterReview = nextStep(steps, 1);

  // Nothing due at all → brief note, then auto-advance to the next step. Waits for the probe
  // lookup too: advancing out of step 1 while it is still in flight would race the probe
  // step into existence just as the session moved past it.
  useEffect(() => {
    if (step !== 1 || due === null || plan === null || patternPlan === null || plan.total > 0) {
      return;
    }
    const t = setTimeout(() => {
      setReviewedCount((c) => c ?? 0);
      setStep(afterReview);
    }, 1600);
    return () => clearTimeout(t);
  }, [step, plan, patternPlan, due, afterReview]);

  // A resume point in the pattern step whose queue is empty now (its last card was graded just
  // before a reload) moves on without a screen.
  useEffect(() => {
    if (step === 4 && patternPlan !== null && patternPlan.total === 0) setStep(2);
  }, [step, patternPlan]);

  const finishTraining = useCallback(
    ({ answered }: { answered: number; correct: number }) => {
      clearResume(RESUME_SURFACE);
      setTrainedCount(answered);
      setStep(3);
      void logSessionDurably({
        date: localDateString(),
        reviewed: reviewedCount,
        trained: answered,
        ts: Date.now(),
      });
    },
    [reviewedCount],
  );

  const finishProbes = useCallback(({ answered }: { answered: number; correct: number }) => {
    setProbedCount(answered);
    setProbesDone(true);
    setStep(1);
  }, []);

  // Empty training pool (nothing eligible yet) → same brief-note-then-advance.
  useEffect(() => {
    if (step !== 2 || !trainingEmpty) return;
    const t = setTimeout(() => finishTraining({ answered: 0, correct: 0 }), 1600);
    return () => clearTimeout(t);
  }, [step, trainingEmpty, finishTraining]);

  // Persist the lesson point (steps 0–2; finishTraining clears it).
  //
  // Not before the probe check has resolved. `step` starts at 1, and saving that while
  // the due-probe lookup is still in flight would write a resume point saying "already
  // past the probes" — so the next reload would honour it and skip step 0 for the rest
  // of the day. Every day a probe came due, one reload would silently cancel it.
  useEffect(() => {
    if (step === 3 || due === null) return;
    saveResume<SessionResume>(RESUME_SURFACE, { step, reviewedCount, probesDone, patternCount });
  }, [step, reviewedCount, probesDone, patternCount, due]);

  function finishReview() {
    // accumulate across optional extra rounds
    setReviewedCount((c) => (c ?? 0) + (plan?.total ?? 0));
    setReviewDone(true);
  }

  function finishPattern() {
    setPatternCount(patternPlan?.total ?? 0);
    setPatternDone(true);
  }

  function continueReview() {
    setReviewDone(false);
    setPlan(null); // back to the loading state until the new round's plan lands
    rerun(['plan']);
  }

  // Skipping step 0 does not discard the probe — it stays due and comes back tomorrow
  // with its stage intact (dueProbe counts probes taken, not days offered). The flag only
  // stops it from reappearing on every reload for the rest of today.
  function skip(to: Step) {
    if (step === 0) setProbesDone(true);
    setStep(to);
  }

  const skipTarget: Step | null =
    step === 0
      ? 1
      : step === 1 && !reviewDone
        ? afterReview
        : step === 4 && !patternDone
          ? 2
          : step === 2
            ? 3
            : null;
  const skippedLabel = pick(lang, UI.skipped);

  if (failedReads.length > 0) {
    return <ProgressLoadError onRetry={() => rerun(failedReads)} />;
  }

  // The step list waits for the pattern plan too, so the header never gains a step mid-view.
  if (doneToday === null || due === null || patternPlan === null) {
    return <LoadingNote />;
  }

  // Already completed today → quiet gate with an explicit escape hatch.
  if (doneToday && !repeatAnyway) {
    return (
      <div className="rounded-lg border border-stone-200 bg-white p-8 text-center dark:border-stone-700 dark:bg-stone-800">
        <p className="text-2xl text-green-600 dark:text-green-400">✓</p>
        <p lang={uiLang} className="mt-2 font-semibold">
          {t('session.doneToday', uiLang)}
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {pick(lang, UI.doneTodayHint)}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => setRepeatAnyway(true)}
            className="rounded-md border border-stone-300 px-5 py-2 text-sm font-semibold text-stone-700 hover:border-amber-500 dark:border-stone-600 dark:text-stone-200 dark:hover:border-amber-500"
          >
            {t('session.repeat', uiLang)}
          </button>
          <a
            href={withBase('/')}
            className="text-sm text-stone-400 hover:text-stone-600 dark:hover:text-stone-300"
          >
            {t('session.toHome', uiLang)}
          </a>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* slim step header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ol className="flex flex-wrap items-center gap-2 text-sm">
          {steps.map((n, i) => (
            <li key={n} className="flex items-center gap-2">
              {i > 0 && <span className="text-stone-300 dark:text-stone-600">→</span>}
              <span className="flex items-center gap-1.5">
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold ${
                    step === n
                      ? 'bg-amber-600 text-white'
                      : stepBefore(n, step)
                        ? 'bg-stone-300 text-stone-600 dark:bg-stone-600 dark:text-stone-300'
                        : 'border border-stone-300 text-stone-400 dark:border-stone-600 dark:text-stone-500'
                  }`}
                >
                  {i + 1}
                </span>
                <span
                  lang={uiLang}
                  className={
                    step === n
                      ? 'font-semibold text-stone-900 dark:text-stone-100'
                      : 'text-stone-400 dark:text-stone-500'
                  }
                >
                  {t(STEP_LABELS[n], uiLang)}
                </span>
              </span>
            </li>
          ))}
        </ol>
        {skipTarget !== null && (
          <button
            type="button"
            onClick={() => skip(skipTarget)}
            className="min-h-11 text-xs text-stone-400 hover:text-stone-600 dark:hover:text-stone-300 sm:min-h-0"
          >
            {t('action.skip', uiLang)}
          </button>
        )}
      </div>

      <div className="mt-6">
        {step === 0 && <ProbeStep due={due} sets={sets} cap={probeCap} onFinished={finishProbes} />}

        {step === 1 &&
          (plan === null ? (
            <LoadingNote />
          ) : plan.total === 0 ? (
            <p className="rounded-lg border border-stone-200 bg-white p-6 text-center text-sm text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
              <span lang={uiLang}>
                {t(afterReview === 4 ? 'session.noCardsDuePattern' : 'session.noCardsDue', uiLang)}
              </span>
            </p>
          ) : (
            <>
              <FlashcardSession
                key={rounds.plan}
                cards={plan.queue}
                queue={plan.queue}
                onFinished={finishReview}
              />
              {reviewDone && (
                <div className="mt-4 flex flex-col items-center gap-2 text-center">
                  <button
                    type="button"
                    onClick={() => setStep(afterReview)}
                    className="rounded-md bg-amber-600 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-700"
                  >
                    {t('action.next', uiLang)}
                  </button>
                  {plan.dueRemaining > 0 && (
                    <button
                      type="button"
                      onClick={continueReview}
                      lang={uiLang}
                      className="text-xs text-stone-400 hover:text-stone-600 dark:hover:text-stone-300"
                    >
                      {plan.dueRemaining === 1
                        ? t('session.oneCardDue', uiLang)
                        : t('session.moreCardsDue', uiLang).replace(
                            '{n}',
                            String(plan.dueRemaining),
                          )}
                    </button>
                  )}
                </div>
              )}
            </>
          ))}

        {step === 4 && patternPlan !== null && patternPlan.total > 0 && (
          <>
            <FlashcardSession
              cards={patternPlan.queue}
              queue={patternPlan.queue}
              onFinished={finishPattern}
            />
            {patternDone && (
              <div className="mt-4 text-center">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="rounded-md bg-amber-600 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-700"
                >
                  {t('action.next', uiLang)}
                </button>
              </div>
            )}
          </>
        )}

        {step === 2 && (
          <MixedTraining
            sets={sets}
            spine={spine}
            nodes={nodes}
            doors={doors}
            count={TRAINING_COUNT}
            onFinished={finishTraining}
            onEmpty={() => setTrainingEmpty(true)}
            resumeKey="session"
          />
        )}

        {step === 3 && (
          <div>
            {failedToday !== null && failedToday.length > 0 && (
              <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-6 dark:border-amber-800 dark:bg-amber-900/20">
                <p lang="de" className="font-semibold text-stone-900 dark:text-stone-100">
                  {t('probe.remediationTitle', uiLang)}
                </p>
                <ul className="mt-3 space-y-3 text-sm text-stone-700 dark:text-stone-300">
                  {failedToday.map(({ family, exhausted }) => {
                    const node = nodeById.get(family.topicId);
                    const recommended = family.focus
                      ? remediationSetFor(
                          family.focus,
                          family.topicId,
                          orderedSetsForTopic(family.topicId),
                        )
                      : undefined;
                    const recTitle = recommended
                      ? recommended.title
                        ? pick(lang, recommended.title)
                        : recommended.setId
                      : undefined;
                    return (
                      <li key={family.setId}>
                        {node ? (
                          <a
                            lang="de"
                            href={node.path}
                            className="font-medium text-amber-800 hover:underline dark:text-amber-300"
                          >
                            {node.title_de}
                          </a>
                        ) : (
                          <span lang="de" className="font-medium">
                            {family.topicId}
                          </span>
                        )}{' '}
                        <span lang="de">{t('probe.remediationFailed', uiLang)}</span>
                        {node && recTitle && (
                          <>
                            {' '}
                            <a
                              href={node.path}
                              className="text-amber-700 hover:underline dark:text-amber-400"
                            >
                              {recTitle}
                            </a>
                          </>
                        )}
                        {exhausted && (
                          <p lang="de" className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                            {t('probe.remediationExhausted', uiLang)}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div className="rounded-lg border border-stone-200 bg-white p-6 dark:border-stone-700 dark:bg-stone-800">
              <NextTopic spine={spine} nodes={nodes} />
              <p className="mt-4 text-sm text-stone-500 dark:text-stone-400">
                {pick(lang, UI.learnHint)}
              </p>
            </div>

            <div className="mt-4 rounded-lg border border-stone-200 bg-white p-6 dark:border-stone-700 dark:bg-stone-800">
              <p className="text-xs uppercase tracking-wide text-stone-400">
                {pick(lang, UI.summary)}
              </p>
              <ul className="mt-2 space-y-1 text-sm text-stone-600 dark:text-stone-300">
                {probedCount !== null && (
                  <li>
                    {pick(lang, UI.delayedChecks)}:{' '}
                    <span className="font-semibold">{probedCount}</span>
                  </li>
                )}
                <li>
                  {pick(lang, UI.cardsReviewed)}:{' '}
                  <span className="font-semibold">{reviewedCount ?? skippedLabel}</span>
                </li>
                {steps.includes(4) && (
                  <li>
                    {pick(lang, UI.patternReviewed)}:{' '}
                    <span className="font-semibold">{patternCount ?? skippedLabel}</span>
                  </li>
                )}
                <li>
                  {pick(lang, UI.itemsAnswered)}:{' '}
                  <span className="font-semibold">{trainedCount ?? skippedLabel}</span>
                </li>
              </ul>
            </div>

            <div className="mt-6 text-center">
              <a
                href={withBase('/')}
                className="inline-block rounded-md bg-amber-600 px-6 py-2 text-sm font-semibold text-white hover:bg-amber-700"
              >
                {t('action.done', uiLang)}
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
