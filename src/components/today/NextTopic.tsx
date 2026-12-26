import { useEffect, useState } from 'react';
import {
  firstOpenTopic,
  masteryGaps,
  nextTopicFor,
  topicCompletion,
  type MasteryGap,
  type TopicNode,
} from '../../lib/mastery';
import { dueCheckpoint, type CheckpointRef } from '../../lib/checkpoint';
import {
  getAttempts,
  getCardStates,
  getLearningGoal,
  getTopicsState,
  withReadRetry,
} from '../../lib/store';
import { hasSeenData } from '../../lib/write-journal';
import ProgressLoadError from '../ProgressLoadError';
import { pick } from '../../lib/prefs';
import { t } from '../../lib/strings';
import { REQ_KEYS, reqValue } from '../topic/mastery-reqs';
import { useExplainLang, useProgressSyncRound, useUiLang } from '../hooks';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md).
    `{…}` placeholders are replaced by the caller. */
const UI = {
  nextTopic: {
    en: 'Suggested next topic',
    ru: 'Следующая тема',
    uk: 'Наступна тема',
    de: 'Vorschlag für das nächste Thema',
  },
  openTopic: {
    en: 'First open topic',
    ru: 'Первая открытая тема',
    uk: 'Перша відкрита тема',
    de: 'Erstes offenes Thema',
  },
  allLessons: {
    en: 'All lessons complete',
    ru: 'Все уроки пройдены',
    uk: 'Усі уроки пройдено',
    de: 'Alle Lektionen abgeschlossen',
  },
  measure: {
    en: 'Measure what you can already do at this level.',
    ru: 'Проверьте, что вы уже умеете на этом уровне.',
    uk: 'Перевірте, що ви вже вмієте на цьому рівні.',
    de: 'Prüf, was du auf diesem Niveau schon kannst.',
  },
  masteredOf: {
    en: 'Topics mastered: {done} of {total}',
    ru: 'Освоено тем: {done} из {total}',
    uk: 'Опановано тем: {done} із {total}',
    de: 'Gemeisterte Themen: {done} von {total}',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

interface Props {
  /** topic ids in recommended-path order (getCurriculum().spine) */
  spine: string[];
  nodes: TopicNode[];
  /** every level checkpoint in the content; the due one (if any) is surfaced */
  checkpoints?: CheckpointRef[];
  /** also name the first topic that is not mastered yet, when it is not the suggested one */
  showOpen?: boolean;
}

const NO_CHECKPOINTS: CheckpointRef[] = [];

/** The open topic with what it still lacks for "Gemeistert" — empty until it has been practised. */
interface OpenTopic {
  node: TopicNode;
  missing: MasteryGap[];
}

export default function NextTopic({
  spine,
  nodes,
  checkpoints = NO_CHECKPOINTS,
  showOpen = false,
}: Props) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const [suggestion, setSuggestion] = useState<TopicNode | null>(null);
  const [open, setOpen] = useState<OpenTopic | null>(null);
  const [mastered, setMastered] = useState(0);
  const [checkpoint, setCheckpoint] = useState<CheckpointRef | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadRound, setLoadRound] = useState(0);
  const syncRound = useProgressSyncRound();

  useEffect(() => {
    void withReadRetry(
      () => Promise.all([getAttempts(), getCardStates(), getTopicsState(), getLearningGoal()]),
      { surface: 'heute/next-topic' },
    ).then(
      ([attempts, cards, topics, goal]) => {
        // A veteran profile reading back empty is a stalled store — recommending
        // unit 1 from it is the "shows no progress" defect. Error out instead.
        if (
          attempts.length === 0 &&
          Object.keys(cards).length === 0 &&
          (hasSeenData('cards') || hasSeenData('attempts'))
        ) {
          setLoadError(true);
          return;
        }
        setLoadError(false);
        const ctx = { attempts, cards, topics };
        // Goal-aware, the same answer Themen marks "aktuell": a learner who set a goal
        // sees the next open topic on its route, not the next one in spine order.
        const next = nextTopicFor(spine, nodes, ctx, goal);
        setSuggestion(next ?? null);
        const first = showOpen ? firstOpenTopic(spine, nodes, ctx) : undefined;
        setOpen(
          first && first.id !== next?.id
            ? {
                node: first,
                missing:
                  topicCompletion(first, ctx).auto === 'practiced'
                    ? masteryGaps(first, ctx).filter((gap) => !gap.met)
                    : [],
              }
            : null,
        );
        setMastered(nodes.filter((n) => topicCompletion(n, ctx).tier === 'mastered').length);
        setCheckpoint(dueCheckpoint(checkpoints, nodes, ctx) ?? null);
      },
      () => setLoadError(true),
    );
  }, [spine, nodes, checkpoints, showOpen, loadRound, syncRound]);

  if (loadError) {
    return <ProgressLoadError onRetry={() => setLoadRound((r) => r + 1)} />;
  }

  if (!suggestion && !open && !checkpoint) return null;

  return (
    <div>
      {suggestion && (
        <>
          <p className="text-xs uppercase tracking-wide text-stone-400">
            {pick(lang, UI.nextTopic)}
          </p>
          <a href={suggestion.path} className="mt-1 block">
            <span
              lang="de"
              className="text-xl font-bold text-amber-700 hover:underline dark:text-amber-400"
            >
              {suggestion.title_de}
            </span>
            <span className="mt-0.5 block text-sm text-stone-500 dark:text-stone-400">
              {/* Under de the German title above is the title: only the level follows it. */}
              {[
                pick(lang, {
                  en: suggestion.title_en,
                  ru: suggestion.title_ru,
                  uk: suggestion.title_uk,
                  de: '',
                }),
                suggestion.level,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </a>
        </>
      )}
      {open && (
        <div
          className={suggestion ? 'mt-3 border-t border-stone-200 pt-3 dark:border-stone-700' : ''}
        >
          <p className="text-xs uppercase tracking-wide text-stone-400">
            {pick(lang, UI.openTopic)}
          </p>
          <a href={open.node.path} className="mt-1 block">
            <span
              lang="de"
              className="font-bold text-amber-700 hover:underline dark:text-amber-400"
            >
              {open.node.title_de}
            </span>
            <span lang={uiLang} className="mt-0.5 block text-sm text-stone-500 dark:text-stone-400">
              {[
                open.node.level,
                ...open.missing.map((gap) => `${t(REQ_KEYS[gap.req], uiLang)}: ${reqValue(gap)}`),
              ].join(' · ')}
            </span>
          </a>
        </div>
      )}
      {checkpoint && (
        <div
          className={
            suggestion || open ? 'mt-4 border-t border-stone-200 pt-3 dark:border-stone-700' : ''
          }
        >
          <p className="text-xs uppercase tracking-wide text-stone-400">
            {pick(lang, UI.allLessons)}
          </p>
          <a href={checkpoint.path} className="mt-1 block">
            <span className="text-xl font-bold text-amber-700 hover:underline dark:text-amber-400">
              {checkpoint.title} →
            </span>
            <span className="mt-0.5 block text-sm text-stone-500 dark:text-stone-400">
              {pick(lang, UI.measure)}
            </span>
          </a>
        </div>
      )}
      <p className="mt-3 text-xs text-stone-400">
        {pick(lang, UI.masteredOf)
          .replace('{done}', String(mastered))
          .replace('{total}', String(nodes.length))}
      </p>
    </div>
  );
}
