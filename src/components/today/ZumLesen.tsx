import { useEffect, useState } from 'react';
import {
  getAttempts,
  getCardStates,
  getDiscoveryRead,
  getLearningGoal,
  getTopicsState,
  localDateString,
  withReadRetry,
} from '../../lib/store';
import { reachedLevel, type LevelDoor } from '../../lib/level-gate';
import { discoveryOfferFor, type DiscoveryPieceRef } from '../../lib/discovery-offer';
import type { TopicNode } from '../../lib/mastery';
import { pick } from '../../lib/prefs';
import { t } from '../../lib/strings';
import { useExplainLang, useProgressSyncRound, useUiLang } from '../hooks';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  optional: {
    en: 'optional, not part of the session',
    ru: 'по желанию, не входит в сессию',
    uk: 'за бажанням, не входить до сесії',
    de: 'freiwillig, nicht Teil der Session',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

interface Props {
  /** every reviewed Entdecken piece, collected at build time */
  pieces: DiscoveryPieceRef[];
  /** spine, topic graph and checkpoints, for the level gate (src/lib/level-gate.ts) */
  spine: string[];
  nodes: TopicNode[];
  doors: readonly LevelDoor[];
}

/**
 * One quiet line below the day's work: an Entdecken piece to read, chosen by `discoveryOfferFor`
 * at the learner's reached level. Never part of the session plan or of any count, and absent when
 * nothing is left to offer. Like the probe backlog card, a read that stalls renders nothing: an
 * offer computed from no data would be a guess.
 */
export default function ZumLesen({ pieces, spine, nodes, doors }: Props) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const [offer, setOffer] = useState<DiscoveryPieceRef | null>(null);
  const syncRound = useProgressSyncRound();

  useEffect(() => {
    let cancelled = false;
    void withReadRetry(
      () =>
        Promise.all([
          getAttempts(),
          getCardStates(),
          getTopicsState(),
          getLearningGoal(),
          getDiscoveryRead(),
        ]),
      { surface: 'heute/zum-lesen' },
    ).then(
      ([attempts, cards, topics, goal, read]) => {
        if (cancelled) return;
        const reached = reachedLevel({ spine, nodes, doors, goal }, { attempts, cards, topics });
        setOffer(discoveryOfferFor(pieces, reached, read, localDateString()) ?? null);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [pieces, spine, nodes, doors, syncRound]);

  if (offer === null) return null;

  return (
    <p className="mt-4 text-sm text-stone-500 dark:text-stone-400">
      <span lang={uiLang} className="font-semibold text-stone-600 dark:text-stone-300">
        {t('today.zumLesen', uiLang)}:
      </span>{' '}
      <a
        href={offer.path}
        lang="de"
        // The gloss as a tooltip; under de the German title is the title, so there is none.
        title={
          pick(lang, {
            en: offer.title_en,
            ru: offer.title_ru,
            uk: offer.title_uk,
            de: '',
          }) || undefined
        }
        className="inline-block py-3 font-semibold text-amber-700 hover:underline dark:text-amber-400"
      >
        {offer.title_de}
      </a>{' '}
      · {offer.level} <span className="text-stone-400">— {pick(lang, UI.optional)}</span>
    </p>
  );
}
