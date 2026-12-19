import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AtlasGroup } from '@da/schema';
import { loadResume, saveResume } from '../../lib/resume';
import { retireTopicsView, sanitizeThemenResume, type ThemenResume } from './themen-resume';
import {
  getAttempts,
  getCardStates,
  getLearningGoal,
  getTopicsState,
  setLearningGoal,
  withReadRetry,
  type LearningGoal,
} from '../../lib/store';
import { hasSeenData } from '../../lib/write-journal';
import ProgressLoadError from '../ProgressLoadError';
import {
  goalRoute,
  levelRemaining,
  nextTopicFor,
  topicCompletion,
  type Completion,
  type TopicContext,
} from '../../lib/mastery';
import {
  blockedByEarlier,
  checkpointCovered,
  checkpointOutcomeResults,
} from '../../lib/checkpoint';
import { pick } from '../../lib/prefs';
import { t } from '../../lib/strings';
import { useExplainLang, useUiLang } from '../hooks';
import OverviewTable from './OverviewTable';
import type { CheckpointState } from './CheckpointRow';
import type {
  ActiveGoal,
  CourseTopic,
  CourseUnit,
  LevelFilter,
  PathCheckpoint,
  StatusFilter,
} from './course';

export type { CourseTopic, CourseUnit, PathCheckpoint } from './course';

interface Props {
  units: CourseUnit[];
  groups: AtlasGroup[];
  spine: string[];
  checkpoints?: PathCheckpoint[];
}

const NO_CHECKPOINTS: PathCheckpoint[] = [];

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  loadingPath: {
    en: 'Loading your progress…',
    ru: 'Загружаем ваш прогресс…',
    uk: 'Завантажуємо ваш прогрес…',
    de: 'Dein Lernstand wird geladen …',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

/**
 * Themen: every topic of the course in curriculum order, one list (OverviewTable), with each
 * level's checkpoint in its heading. What to do next is Heute's job; this page marks the same
 * topic "aktuell" because both ask `nextTopicFor`.
 */
export default function CurriculumPath({
  units,
  groups,
  spine,
  checkpoints = NO_CHECKPOINTS,
}: Props) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const topics = useMemo(() => units.flatMap((unit) => unit.topics), [units]);
  const byId = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics]);
  const [ctx, setCtx] = useState<TopicContext | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadRound, setLoadRound] = useState(0);
  const [goal, setGoal] = useState<ActiveGoal>();
  const [query, setQuery] = useState('');
  // Lifted from OverviewTable so the whole "where was I" state lives in one place and one
  // resume entry (themen-resume.ts).
  const [ovLevel, setOvLevel] = useState<LevelFilter>('all');
  const [ovStatus, setOvStatus] = useState<StatusFilter>('all');
  const [ovExpandedId, setOvExpandedId] = useState<string>();
  // Guards the persist effect against overwriting the saved entry with the
  // first render's defaults before the restore microtask has applied it.
  const restored = useRef(false);
  const pendingScrollY = useRef(0);
  // A goal-chip click expands the goal's row; the scroll waits for the render that shows it.
  const pendingFocusId = useRef<string>(undefined);
  // Snapshot of the current UI state for the scroll listener — refreshed after
  // every render (dep-less effect), so persist() never reads stale values.
  const stateRef = useRef<Omit<ThemenResume, 'scrollY'>>({
    query: '',
    overview: { level: 'all', status: 'all' },
  });
  useEffect(() => {
    stateRef.current = {
      query,
      overview: { level: ovLevel, status: ovStatus, expandedId: ovExpandedId },
    };
  });

  useEffect(() => {
    retireTopicsView(localStorage);
    const savedResume = loadResume<unknown>('themen');
    queueMicrotask(() => {
      if (savedResume) {
        const s = sanitizeThemenResume(savedResume, {
          levels: new Set(topics.map((topic) => topic.level)),
          topicIds: new Set(topics.map((topic) => topic.id)),
        });
        setQuery(s.query);
        setOvLevel(s.overview.level);
        setOvStatus(s.overview.status);
        setOvExpandedId(s.overview.expandedId);
        pendingScrollY.current = s.scrollY;
      }
      restored.current = true;
    });
    void withReadRetry(
      () => Promise.all([getAttempts(), getCardStates(), getTopicsState(), getLearningGoal()]),
      { surface: 'themen' },
    ).then(
      ([attempts, cards, topicState, activeGoal]) => {
        // A profile that has persisted progress before and reads back nothing at all is a
        // stalled store, not a learner with no history — and on this page "no history"
        // means every topic wears its "Neu" badge and "aktuell" points at unit 1.
        if (
          attempts.length === 0 &&
          Object.keys(cards).length === 0 &&
          (hasSeenData('cards') || hasSeenData('attempts'))
        ) {
          setLoadError(true);
          return;
        }
        setLoadError(false);
        setCtx({ attempts, cards, topics: topicState });
        if (activeGoal?.topicId && byId.has(activeGoal.topicId)) setGoal(activeGoal as ActiveGoal);
      },
      () => setLoadError(true),
    );
  }, [byId, topics, loadRound]);

  const persist = useCallback(() => {
    if (!restored.current) return;
    saveResume<ThemenResume>('themen', { ...stateRef.current, scrollY: window.scrollY });
  }, []);

  // UI-state changes persist immediately; scroll persists debounced, plus a
  // last write on pagehide so an abrupt tab kill still keeps the position.
  useEffect(() => {
    persist();
  }, [query, ovLevel, ovStatus, ovExpandedId, persist]);
  useEffect(() => {
    let timer: number | undefined;
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(persist, 250);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', persist);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', persist);
    };
  }, [persist]);

  // Restore the scroll offset once, after the saved UI state has been applied
  // and the first data-bearing render has laid the page out. Skip if the
  // learner has already scrolled — their hand beats our memory. Clamp: the
  // restored filters may render a shorter page than the one that was left.
  useEffect(() => {
    if (!ctx) return;
    const y = pendingScrollY.current;
    if (y <= 0) return;
    pendingScrollY.current = 0;
    requestAnimationFrame(() => {
      if (window.scrollY > 0) return;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, Math.min(y, Math.max(0, max)));
    });
  }, [ctx]);

  useEffect(() => {
    const id = pendingFocusId.current;
    if (!id || ovExpandedId !== id) return;
    pendingFocusId.current = undefined;
    document.getElementById(`overview-row-${id}`)?.scrollIntoView({ block: 'center' });
  }, [ovExpandedId, ovLevel, ovStatus, query]);

  const completions = useMemo(
    () =>
      new Map<string, Completion>(
        ctx ? topics.map((topic) => [topic.id, topicCompletion(topic, ctx)]) : [],
      ),
    [ctx, topics],
  );
  const next = ctx ? byId.get(nextTopicFor(spine, topics, ctx, goal)?.id ?? '') : undefined;
  const routeIds = useMemo(
    () => new Set(goal ? goalRoute(goal.topicId, spine, topics).map((node) => node.id) : []),
    [goal, spine, topics],
  );
  const checkpointStates = useMemo(() => {
    const byLevel = new Map<string, CheckpointState>();
    if (!ctx) return byLevel;
    for (const checkpoint of checkpoints) {
      byLevel.set(checkpoint.level, {
        checkpoint,
        remaining: levelRemaining(checkpoint.level, topics, ctx),
        summary: checkpointOutcomeResults(checkpoint.items, ctx.attempts, checkpoint.setId),
        // Heute offers the lowest incomplete checkpoint (`dueCheckpoint`); this list must say
        // the same thing, or the two screens disagree about what to do next. That means asking
        // `checkpointCovered` — the rule `dueCheckpoint` asks — and not merely whether a summary
        // exists: a checkpoint that gained an item has a summary *and* is due.
        covered: checkpointCovered(checkpoint, ctx.attempts),
        blockedBy: blockedByEarlier(checkpoint, checkpoints, ctx),
      });
    }
    return byLevel;
  }, [checkpoints, ctx, topics]);

  async function chooseGoal(topicId?: string) {
    const persisted: LearningGoal = { ...(topicId ? { topicId } : {}), setAt: Date.now() };
    await setLearningGoal(persisted);
    setGoal(topicId ? (persisted as ActiveGoal) : undefined);
  }

  /** Open the goal's row, clearing any filter that would hide it, and bring it into view. */
  function showGoal(topic: CourseTopic) {
    const tier = completions.get(topic.id)?.tier ?? 'untouched';
    if (ovLevel !== 'all' && ovLevel !== topic.level) setOvLevel('all');
    if (ovStatus !== 'all' && (ovStatus === 'open' ? tier === 'mastered' : ovStatus !== tier))
      setOvStatus('all');
    if (query) setQuery('');
    pendingFocusId.current = topic.id;
    setOvExpandedId(topic.id);
  }

  // `ctx` is null until getAttempts/getCardStates/getTopicsState/getLearningGoal all
  // resolve. Rendering below that point uses an empty `completions` map for every
  // topic, which is indistinguishable from "confirmed untouched" — a stalled read (a
  // backgrounded tab; WebKit is documented to stall IndexedDB transactions there) would
  // render every topic "Neu" and assert no progress at all. Say so explicitly
  // instead: no badge, no claim, until the data is real.
  //
  // And a read that never comes back is not "still loading": the error state is checked
  // FIRST, so a retry drops back into loading rather than the other way round (ADR 0006).
  if (loadError) {
    return (
      <div className="mt-6">
        <ProgressLoadError
          onRetry={() => {
            setLoadError(false);
            setLoadRound((r) => r + 1);
          }}
        />
      </div>
    );
  }

  if (ctx === null) {
    return (
      <p className="mt-6 text-sm text-stone-500 dark:text-stone-400">
        {pick(lang, UI.loadingPath)}
      </p>
    );
  }

  const goalTopic = goal ? byId.get(goal.topicId) : undefined;
  return (
    <div>
      {goalTopic && (
        <p className="mb-4 flex items-center gap-2 text-sm">
          <span className="text-stone-500">{t('topics.goal', uiLang)}:</span>
          <button
            type="button"
            onClick={() => showGoal(goalTopic)}
            lang="de"
            className="font-semibold text-amber-700 hover:underline dark:text-amber-300"
          >
            {goalTopic.title_de}
          </button>
          <button
            type="button"
            onClick={() => void chooseGoal()}
            aria-label={t('topics.clearGoalAria', uiLang)}
            className="text-stone-400 hover:text-red-600"
          >
            ×
          </button>
        </p>
      )}
      <OverviewTable
        units={units}
        groups={groups}
        ctx={ctx}
        completions={completions}
        nextId={next?.id}
        goal={goal}
        routeIds={routeIds}
        checkpoints={checkpointStates}
        query={query}
        level={ovLevel}
        status={ovStatus}
        expandedId={ovExpandedId}
        lang={lang}
        onQuery={setQuery}
        onLevel={setOvLevel}
        onStatus={setOvStatus}
        onExpanded={setOvExpandedId}
        onGoal={chooseGoal}
      />
    </div>
  );
}
