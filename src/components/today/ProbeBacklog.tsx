import { useEffect, useState } from 'react';
import {
  dueProbes,
  MAX_PROBES_PER_SESSION,
  remainingProbeBudget,
  type ProbeFamily,
} from '../../lib/probes';
import {
  getAttempts,
  getCardStates,
  getLearningGoal,
  getTopicsState,
  withReadRetry,
} from '../../lib/store';
import { familiesWithinReach, reachedLevel, type LevelDoor } from '../../lib/level-gate';
import type { TopicNode } from '../../lib/mastery';
import { withBase } from '../../lib/url';
import { pick } from '../../lib/prefs';
import { t } from '../../lib/strings';
import { useExplainLang, useProgressSyncRound, useUiLang } from '../hooks';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md).
    `{n}` is replaced by the caller. */
const UI = {
  waiting: {
    en: '{n} delayed checks are waiting — more than one ordinary session serves.',
    ru: 'Отложенных проверок в очереди: {n} — больше, чем помещается в обычную сессию.',
    uk: 'Відкладених перевірок у черзі: {n} — більше, ніж уміщається у звичайну сесію.',
    de: '{n} Abstandsproben warten — mehr, als eine normale Session schafft.',
  },
  clear: {
    en: 'Clear up to twelve in one visit',
    ru: 'Разобрать до двенадцати за один визит',
    uk: 'Пройти до дванадцяти за один раз',
    de: 'Bis zu zwölf auf einmal erledigen',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

interface Props {
  /** derived at build time from the content (probeFamilies in src/lib/probes.ts) */
  families: ProbeFamily[];
  /** spine, topic graph and checkpoints, for the level gate (src/lib/level-gate.ts) */
  spine: string[];
  nodes: TopicNode[];
  doors: readonly LevelDoor[];
}

/**
 * The "Probe-Rückstand" card: visible only while more probes are due than one ordinary
 * session serves (MAX_PROBES_PER_SESSION) — below that, the daily session's step 0
 * drains the debt by itself and the card would just be noise — **and** while today's
 * derived probe budget is not spent (remainingProbeBudget in src/lib/probes.ts).
 * Without the budget gate, finishing a catch-up run landed right back on Heute with a
 * still-over-cap backlog re-showing the card, and the whole debt could be chained
 * back-to-back in one sitting — exactly the exam the daily ceiling exists to prevent.
 * Both caps and their sizing rationale live in src/lib/probes.ts. Links to
 * the probes-only catch-up run at /ueben/proben. Like all probe state, everything here
 * is derived from the attempt log.
 */
export default function ProbeBacklog({ families, spine, nodes, doors }: Props) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const [state, setState] = useState<{ due: number; budget: number } | null>(null);
  const syncRound = useProgressSyncRound();

  useEffect(() => {
    let cancelled = false;
    void withReadRetry(
      () => Promise.all([getAttempts(), getCardStates(), getTopicsState(), getLearningGoal()]),
      { surface: 'heute/probe-backlog' },
    ).then(
      ([attempts, cards, topics, goal]) => {
        if (cancelled) return;
        // A probe above the reached level waits with its level (src/lib/level-gate.ts).
        const reached = reachedLevel({ spine, nodes, doors, goal }, { attempts, cards, topics });
        setState({
          due: dueProbes(familiesWithinReach(families, nodes, reached), attempts).length,
          budget: remainingProbeBudget(families, attempts),
        });
      },
      () => {
        // Stalled: stay null, which renders nothing. This card is an offer, and an offer
        // computed from a read that never came back would be a wrong number either way.
      },
    );
    return () => {
      cancelled = true;
    };
  }, [families, spine, nodes, doors, syncRound]);

  if (state === null || state.due <= MAX_PROBES_PER_SESSION || state.budget <= 0) return null;

  return (
    <a
      href={withBase('/ueben/proben')}
      className="mt-4 block rounded-lg border border-amber-300 bg-amber-50 p-6 hover:border-amber-500 dark:border-amber-800 dark:bg-amber-900/20 dark:hover:border-amber-500"
    >
      <p lang={uiLang} className="font-bold text-stone-900 dark:text-stone-100">
        {t('probe.backlogTitle', uiLang)}
      </p>
      <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
        {pick(lang, UI.waiting).replace('{n}', String(state.due))}
      </p>
      <p className="mt-2 text-sm font-semibold text-amber-700 dark:text-amber-400">
        {pick(lang, UI.clear)} →
      </p>
    </a>
  );
}
