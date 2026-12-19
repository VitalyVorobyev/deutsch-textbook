import { useEffect, useMemo, useState } from 'react';
import { dueProbes, probeFamilies, remainingProbeBudget, type DueProbe } from '../../lib/probes';
import {
  getAttempts,
  getCardStates,
  getLearningGoal,
  getTopicsState,
  withReadRetry,
} from '../../lib/store';
import { familiesWithinReach, reachedLevel, type LevelDoor } from '../../lib/level-gate';
import type { TopicNode } from '../../lib/mastery';
import ProgressLoadError from '../ProgressLoadError';
import { withBase } from '../../lib/url';
import { useExplainLang } from '../hooks';
import { pick } from '../../lib/prefs';
import type { TrainingSet } from '../training/MixedTraining';
import ProbeStep from './ProbeStep';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  noneDue: {
    en: 'No delayed checks are waiting right now — the backlog is clear.',
    ru: 'Отложенных проверок сейчас нет — задолженность разобрана.',
    uk: 'Відкладених перевірок зараз немає — черга порожня.',
    de: 'Gerade wartet keine Abstandsprobe — der Rückstand ist abgearbeitet.',
  },
  budgetSpent: {
    en: 'Probes measure cold-start memory, and fatigue would blur exactly that. The queue is not lost — it comes back tomorrow.',
    ru: 'Проверки измеряют память на холодную голову — усталость исказила бы результат. Очередь не пропадёт: она вернётся завтра.',
    uk: 'Перевірки міряють, що ви пам’ятаєте без розминки, а втома розмила б саме це. Черга не зникне — вона повернеться завтра.',
    de: 'Abstandsproben messen, was du ohne Aufwärmen noch weißt — Müdigkeit würde genau das verfälschen. Die Warteschlange geht nicht verloren, sie ist morgen wieder da.',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

/**
 * The probes-only catch-up run behind the Heute "Probe-Rückstand" card.
 *
 * One visit, nothing but due probes: no review and no training precede them, so every
 * answer is a cold-start measurement by construction — the reason this exists instead
 * of a raised session cap. It serves the due queue most overdue first (dueProbes' own
 * ordering), and ProbeStep logs each answer exactly like an ordinary step-0 probe
 * attempt — probe state stays derived from the attempt log, so a served probe simply
 * stops being due and nothing new is stored.
 *
 * The run is capped by today's *remaining* derived budget, not the visit constant
 * (remainingProbeBudget in src/lib/probes.ts): MAX_PROBES_PER_CATCHUP is a daily
 * ceiling, and probes the ordinary session already served count against it. The Heute
 * card applies the same gate, but this route is reachable without the card, so it
 * defends itself — a spent budget gets a friendly stop instead of more probes.
 *
 * On finish it returns to Heute; remaining debt stays due and drains tomorrow.
 */
export default function ProbeCatchUp({
  sets,
  spine,
  nodes,
  doors,
}: {
  sets: TrainingSet[];
  /** spine, topic graph and checkpoints, for the level gate (src/lib/level-gate.ts) */
  spine: string[];
  nodes: TopicNode[];
  doors: readonly LevelDoor[];
}) {
  const lang = useExplainLang();
  const families = useMemo(() => probeFamilies(sets), [sets]);
  // null = still reading the attempt log
  const [state, setState] = useState<{ due: DueProbe[]; budget: number } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadRound, setLoadRound] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void withReadRetry(
      () => Promise.all([getAttempts(), getCardStates(), getTopicsState(), getLearningGoal()]),
      { surface: 'proben' },
    ).then(
      ([attempts, cards, topics, goal]) => {
        if (cancelled) return;
        setLoadError(false);
        // A probe above the reached level waits with its level (src/lib/level-gate.ts).
        const reached = reachedLevel({ spine, nodes, doors, goal }, { attempts, cards, topics });
        setState({
          due: dueProbes(familiesWithinReach(families, nodes, reached), attempts),
          budget: remainingProbeBudget(families, attempts),
        });
      },
      () => {
        // "Keine Rückfragen fällig" from a stalled read is the one answer this page must
        // never give: the probes stay due and the learner is told they are not.
        if (!cancelled) setLoadError(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [families, spine, nodes, doors, loadRound]);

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

  if (state === null) {
    return <p className="text-sm text-stone-500 dark:text-stone-400">…</p>;
  }

  if (state.due.length === 0) {
    return (
      <div className="rounded-lg border border-stone-200 bg-white p-8 text-center dark:border-stone-700 dark:bg-stone-800">
        <p lang="de" className="font-semibold">
          Keine Rückfragen fällig
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">{pick(lang, UI.noneDue)}</p>
        <a
          href={withBase('/')}
          className="mt-4 inline-block rounded-md bg-amber-600 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-700"
        >
          Zur Startseite
        </a>
      </div>
    );
  }

  if (state.budget <= 0) {
    return (
      <div className="rounded-lg border border-stone-200 bg-white p-8 text-center dark:border-stone-700 dark:bg-stone-800">
        <p lang="de" className="font-semibold">
          Für heute ist genug geprüft — der Rest ist morgen dran.
        </p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {pick(lang, UI.budgetSpent)}
        </p>
        <a
          href={withBase('/')}
          className="mt-4 inline-block rounded-md bg-amber-600 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-700"
        >
          Zur Startseite
        </a>
      </div>
    );
  }

  return (
    <ProbeStep
      due={state.due}
      sets={sets}
      cap={state.budget}
      onFinished={() => window.location.assign(withBase('/'))}
    />
  );
}
