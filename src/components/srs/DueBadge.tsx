import { useEffect, useMemo, useState } from 'react';
import type { ReviewGate, ReviewPlanResult } from '../../lib/decks';
import { patternCardRefs, planCardRun, type PatternWords } from '../../lib/karten';
import type { CardFamily, CardRef } from '../../lib/srs';
import {
  getAttempts,
  getCardStates,
  getLearningGoal,
  getTopicsState,
  withReadRetry,
} from '../../lib/store';
import { deckCardRefs, type DeckWords } from '../../lib/vocab-mastery';
import { getDailyNewCardsFor, pick } from '../../lib/prefs';
import { t } from '../../lib/strings';
import { useExplainLang, useProgressSyncRound, useUiLang } from '../hooks';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  due: { en: 'due', ru: 'к повторению', uk: 'до повторення', de: 'fällig' },
  cardsDue: {
    en: 'cards due for review',
    ru: 'карточек к повторению',
    uk: 'карток до повторення',
    de: 'Karten fällig',
  },
  notStarted: {
    en: 'Flashcards appear as soon as you open your first topic.',
    ru: 'Карточки появятся, как только вы откроете первую тему.',
    uk: 'Картки з’являться, щойно ви відкриєте першу тему.',
    de: 'Karten erscheinen, sobald du dein erstes Thema öffnest.',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

/**
 * Which card family the badge counts, as compact card identities: the badge plans from card ids
 * alone. Handing it the built cards inlined every gloss and example of the corpus into Heute —
 * 9.2 MB to show a number. `decks` counts word cards (headwords per deck); `patterns` counts
 * Formen and Muster cards (src/lib/karten.ts `patternWordsOf`), as the Karten button does.
 */
type Source = { decks: DeckWords[]; patterns?: never } | { patterns: PatternWords; decks?: never };

type Props = Source & {
  /** compact renders just "n due" text; full renders the Today-page call to action */
  variant?: 'compact' | 'full';
  /** when set, the "new" count only counts eligible decks — must match the
      gate of the queue this badge advertises (the compact variant never
      shows fresh, so per-deck badges don't need it) */
  gate?: ReviewGate;
};

export default function DueBadge({ decks, patterns, variant = 'compact', gate }: Props) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const family: CardFamily = patterns ? 'pattern' : 'vocab';
  const cards = useMemo(
    () => (patterns ? patternCardRefs(patterns) : (decks ?? []).flatMap(deckCardRefs)),
    [decks, patterns],
  );
  const [plan, setPlan] = useState<ReviewPlanResult<CardRef> | null>(null);
  const [started, setStarted] = useState(true);
  // A budget changed in the profile menu re-plans the badge on the page it was changed on.
  const [capRound, setCapRound] = useState(0);
  // A cloud pull that merged another device's work re-plans it too: the count it showed was
  // planned from the local store before the merge landed.
  const syncRound = useProgressSyncRound();
  useEffect(() => {
    const onChange = () => setCapRound((n) => n + 1);
    window.addEventListener('da:newcardschange', onChange);
    return () => window.removeEventListener('da:newcardschange', onChange);
  }, []);

  useEffect(() => {
    // A stalled read leaves `plan` null and the badge renders nothing. That is the
    // honest state for a badge — but only the retries make it recoverable without a
    // reload, and `planReview` must never be handed a read that did not come back.
    void withReadRetry(
      () =>
        Promise.all([
          getCardStates(),
          gate ? getAttempts() : [],
          gate ? getTopicsState() : {},
          gate ? getLearningGoal() : undefined,
        ]),
      { surface: 'due-badge' },
    ).then(
      ([s, attempts, topics, goal]) => {
        setStarted(Object.keys(s).length > 0);
        // The same plan, and the same daily budget, as the run the badge links to, so the
        // numbers agree.
        setPlan(
          planCardRun(
            cards,
            gate,
            { attempts, cards: s, topics, goal },
            { family, dailyNewCap: getDailyNewCardsFor(family) },
          ),
        );
      },
      () => {
        setPlan(null);
      },
    );
  }, [cards, family, gate, capRound, syncRound]);

  if (!plan) return null;

  if (variant === 'compact') {
    if (plan.dueCount === 0) return null;
    return (
      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900 dark:text-amber-200">
        {plan.dueCount} {pick(lang, UI.due)}
      </span>
    );
  }

  if (plan.total === 0) {
    // A zero the learner has earned ("nothing is due today") and a zero that
    // only means "you haven't started" look identical but say opposite things.
    // Fresh cards are gated on opening a topic (see eligibleFreshCards), so the
    // second is exactly what a new profile sees — and it reads as broken.
    return (
      <div>
        <p className="text-4xl font-bold">0</p>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {started ? pick(lang, UI.cardsDue) : pick(lang, UI.notStarted)}
        </p>
      </div>
    );
  }

  const parts: string[] = [];
  if (plan.dueCount > 0)
    parts.push(t('flashcards.due', uiLang).replace('{n}', String(plan.dueCount)));
  if (plan.freshCount > 0)
    parts.push(t('flashcards.new', uiLang).replace('{n}', String(plan.freshCount)));

  return (
    <div>
      <p className="text-4xl font-bold">{plan.total}</p>
      <p lang={uiLang} className="mt-1 text-sm text-stone-500 dark:text-stone-400">
        {parts.join(' · ')}
      </p>
    </div>
  );
}
