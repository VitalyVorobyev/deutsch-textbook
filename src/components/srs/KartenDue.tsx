/**
 * The due line under each of the Karten page's two start buttons, from one island and one store
 * read. The buttons are static links in the page; each line renders into its button's
 * `[data-karten-due]` slot through a portal, as the deck summaries do (VocabMastery.tsx).
 *
 * The counts come from `planKarten` (src/lib/karten.ts), the plan the run behind each button makes.
 * Until the read is back, and if it fails, a slot stays empty — never a confident `0`.
 */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReviewGate, ReviewPlanResult } from '../../lib/decks';
import { planKarten, type KartenPlans, type PatternWords } from '../../lib/karten';
import { getDailyNewCards, getDailyNewPatternCards } from '../../lib/prefs';
import type { CardRef } from '../../lib/srs';
import {
  getAttempts,
  getCardStates,
  getLearningGoal,
  getTopicsState,
  withReadRetry,
} from '../../lib/store';
import { t } from '../../lib/strings';
import type { DeckWords } from '../../lib/vocab-mastery';
import { useProgressSyncRound, useUiLang } from '../hooks';

interface Props {
  decks: DeckWords[];
  patterns: PatternWords;
  gate: ReviewGate;
}

function DueLine({ plan }: { plan: ReviewPlanResult<CardRef> }) {
  const uiLang = useUiLang();
  const parts: string[] = [];
  if (plan.dueCount > 0)
    parts.push(t('flashcards.due', uiLang).replace('{n}', String(plan.dueCount)));
  if (plan.freshCount > 0)
    parts.push(t('flashcards.new', uiLang).replace('{n}', String(plan.freshCount)));
  return <>{parts.length > 0 ? parts.join(' · ') : t('karten.nothingDue', uiLang)}</>;
}

export default function KartenDue({ decks, patterns, gate }: Props) {
  const [plans, setPlans] = useState<KartenPlans | null>(null);
  // A budget changed in the profile menu (either family), or a cloud pull that merged another
  // device's work, re-plans the lines on the page they were changed on — as Heute's tiles do.
  const [capRound, setCapRound] = useState(0);
  const syncRound = useProgressSyncRound();
  useEffect(() => {
    const onChange = () => setCapRound((n) => n + 1);
    window.addEventListener('da:newcardschange', onChange);
    return () => window.removeEventListener('da:newcardschange', onChange);
  }, []);

  useEffect(() => {
    let live = true;
    void withReadRetry(
      () => Promise.all([getCardStates(), getAttempts(), getTopicsState(), getLearningGoal()]),
      { surface: 'karten-due' },
    ).then(
      ([cards, attempts, topics, goal]) => {
        if (!live) return;
        setPlans(
          planKarten(
            decks,
            patterns,
            gate,
            { attempts, cards, topics, goal },
            { words: getDailyNewCards(), patterns: getDailyNewPatternCards() },
          ),
        );
      },
      () => {
        if (live) setPlans(null);
      },
    );
    return () => {
      live = false;
    };
  }, [decks, patterns, gate, capRound, syncRound]);

  // client:only — the static buttons are in the DOM before this first renders.
  const slots = useMemo(
    () =>
      new Map(
        [...document.querySelectorAll<HTMLElement>('[data-karten-due]')].map((el) => [
          el.dataset.kartenDue!,
          el,
        ]),
      ),
    [],
  );
  if (!plans) return null;
  return (
    <>
      {(['words', 'patterns'] as const).map((family) => {
        const slot = slots.get(family);
        return slot ? createPortal(<DueLine plan={plans[family]} />, slot, family) : null;
      })}
    </>
  );
}
