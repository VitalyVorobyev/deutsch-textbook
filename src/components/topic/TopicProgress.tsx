import { useEffect, useState } from 'react';
import {
  getAttempts,
  getCardStates,
  getTopicsState,
  markTopicRead,
  setTopicManual,
  withReadRetry,
  type TopicManual,
} from '../../lib/store';
import ProgressLoadError from '../ProgressLoadError';
import {
  masteryGaps,
  topicCompletion,
  type Completion,
  type MasteryGap,
  type MasteryReq,
  type TopicRollup,
} from '../../lib/mastery';
import { pick } from '../../lib/prefs';
import { t, type StringKey } from '../../lib/strings';
import { useExplainLang, useUiLang } from '../hooks';
import { HelpTip } from '../Tip';
import { PlacedMark, SelfAssessedMark, TierBadge } from './TierBadge';

interface Props {
  topicId: string;
  exerciseSets: string[];
  vocabIds: string[];
  readingIds: string[];
  pretestId?: string;
}

const REQ_KEYS: Record<MasteryReq, StringKey> = {
  attempts: 'mastery.reqAttempts',
  accuracy: 'mastery.reqAccuracy',
  days: 'mastery.reqDays',
  cards: 'mastery.reqCards',
};

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  // The ru values were German before the sweep (an authoring slip the inline
  // ternaries hid) — fixed here rather than preserved byte-exact.
  reopen: { en: 'Reopen', ru: 'Открыть заново', uk: 'Відкрити знову', de: 'Wieder öffnen' },
  markLearned: {
    en: 'Mark as learned',
    ru: 'Отметить как изученное',
    uk: 'Позначити як вивчене',
    de: 'Als gelernt markieren',
  },
  clearManual: {
    en: 'Clear manual state — use activity-based tier',
    ru: 'Сбросить ручной статус — по активности',
    uk: 'Скинути ручний статус — за активністю',
    de: 'Manuellen Stand zurücksetzen — wieder nach Aktivität bewerten',
  },
  auto: { en: 'auto', ru: 'авто', uk: 'авто', de: 'auto' },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

function reqValue(g: MasteryGap): string {
  if (g.req === 'accuracy') return `${g.have} / ${g.need} %`;
  if (g.req === 'cards') return `${g.have}`;
  return `${g.have}/${g.need}`;
}

/** Why this requirement is not met yet — the teaching moment behind the gate. */
const REQ_HINT: Record<MasteryReq, { en: string; ru: string; uk: string; de: string }> = {
  attempts: {
    en: 'Answer at least 5 items from this topic — the pretest does not count.',
    ru: 'Решите хотя бы 5 заданий по теме — претест не считается.',
    uk: 'Розв’яжіть щонайменше 5 завдань із цієї теми — претест не враховується.',
    de: 'Löse mindestens 5 Aufgaben aus diesem Thema — „Was weißt du schon?“ zählt nicht mit.',
  },
  accuracy: {
    en: 'Fewer than 80% of your last 10 answers here were correct. Re-read the article and run the exercises again.',
    ru: 'В последних 10 ответах по теме меньше 80% верных. Перечитайте статью и пройдите упражнения ещё раз.',
    uk: 'З ваших останніх 10 відповідей у цій темі правильних менше ніж 80 %. Перечитайте статтю й пройдіть вправи ще раз.',
    de: 'Von deinen letzten 10 Antworten hier waren weniger als 80 % richtig. Lies den Artikel noch einmal und mach die Übungen erneut.',
  },
  days: {
    en: 'Come back on another day and answer one more item. The gap between sessions is what turns fluency into memory — accuracy inside a single sitting fades fast.',
    ru: 'Вернитесь в другой день и решите ещё одно задание. Именно перерыв между занятиями превращает беглость в память — точность внутри одного захода быстро исчезает.',
    uk: 'Поверніться іншого дня й розв’яжіть ще одне завдання. Саме перерва між заняттями перетворює вправність на пам’ять — точність у межах одного підходу швидко зникає.',
    de: 'Komm an einem anderen Tag wieder und löse noch eine Aufgabe. Erst der Abstand zwischen den Sessions macht aus flüssigem Antworten echtes Behalten — was in einer einzigen Sitzung klappt, verblasst schnell.',
  },
  cards: {
    en: "Review at least one flashcard from this topic's deck.",
    ru: 'Повторите хотя бы одну карточку из словаря темы.',
    uk: 'Повторіть щонайменше одну картку з колоди цієї теми.',
    de: 'Wiederhole mindestens eine Karte aus dem Deck dieses Themas.',
  },
};

/**
 * Topic-header island: marks the article read on mount (idempotent), shows the
 * completion badge, and offers the manual "learned / re-open" override.
 */
export default function TopicProgress(props: Props) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const node: TopicRollup = {
    id: props.topicId,
    exerciseSets: props.exerciseSets,
    vocabIds: props.vocabIds,
    readingIds: props.readingIds,
    pretestId: props.pretestId,
  };
  const [done, setDone] = useState<Completion | null>(null);
  const [gaps, setGaps] = useState<MasteryGap[]>([]);
  const [loadError, setLoadError] = useState(false);

  async function refresh() {
    let read;
    try {
      read = await withReadRetry(
        () => Promise.all([getAttempts(), getCardStates(), getTopicsState()]),
        { surface: 'thema/fortschritt' },
      );
    } catch {
      // The skeleton badge below is indistinguishable from "still loading", so a stall
      // used to leave a pulsing placeholder on the topic page for good.
      setLoadError(true);
      return;
    }
    const [attempts, cards, topics] = read;
    setLoadError(false);
    const ctx = { attempts, cards, topics };
    setDone(topicCompletion(node, ctx));
    setGaps(masteryGaps(node, ctx));
  }

  useEffect(() => {
    void (async () => {
      await markTopicRead(props.topicId);
      await refresh();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.topicId]);

  async function setManual(manual: TopicManual | null) {
    await setTopicManual(props.topicId, manual);
    await refresh();
  }

  if (loadError) {
    return (
      <ProgressLoadError
        compact
        onRetry={() => {
          setLoadError(false);
          void refresh();
        }}
      />
    );
  }

  if (!done) {
    return (
      <span className="inline-block h-5 w-16 animate-pulse rounded-full bg-stone-200 dark:bg-stone-700" />
    );
  }

  const isMastered = done.tier === 'mastered';
  const selfLearned = done.manual === 'learned';
  // The gate is only worth explaining once the learner is actually practising it.
  // (Shown even when self-assessed as learned — the badge stays measured, so the
  // explanation must follow the badge.)
  const missing = gaps.filter((g) => !g.met);
  const showGaps = done.auto === 'practiced' && missing.length > 0;

  // A fragment: the island's wrapper is `display: contents`, so these join the header's chip
  // row and sit on its line. What is still missing for "Gemeistert" is help, not content — it
  // waits behind the "?" beside the badge.
  return (
    <>
      <span className="inline-flex items-center gap-2">
        <TierBadge tier={done.tier} manual={done.manual === 'reopened'} />
        {showGaps && (
          <HelpTip label={t('mastery.missingHeader', uiLang).replace(/:$/, '')}>
            <p lang={uiLang} className="font-semibold">
              {t('mastery.missingHeader', uiLang)}
            </p>
            <ul className="mt-1.5 space-y-0.5">
              {gaps.map((g) => (
                <li key={g.req} className="flex items-baseline justify-between gap-4">
                  <span
                    className={
                      g.met
                        ? 'text-emerald-300 dark:text-emerald-700'
                        : 'font-semibold text-amber-300 dark:text-amber-700'
                    }
                  >
                    <span aria-hidden="true">{g.met ? '✓' : '✗'}</span>{' '}
                    <span lang={uiLang}>{t(REQ_KEYS[g.req], uiLang)}</span>
                  </span>
                  <span className="shrink-0 tabular-nums opacity-80">{reqValue(g)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 border-t border-stone-600 pt-2 text-stone-300 dark:border-stone-300 dark:text-stone-600">
              {pick(lang, REQ_HINT[missing[0]!.req])}
            </p>
          </HelpTip>
        )}
      </span>
      {selfLearned && <SelfAssessedMark />}
      {done.placement && <PlacedMark />}
      {isMastered ? (
        <button
          type="button"
          onClick={() => void setManual('reopened')}
          className="inline-flex min-h-11 items-center text-xs font-medium text-stone-500 underline-offset-2 hover:text-amber-700 hover:underline sm:min-h-0 dark:text-stone-400 dark:hover:text-amber-400"
        >
          {pick(lang, UI.reopen)}
        </button>
      ) : (
        !selfLearned && (
          <button
            type="button"
            onClick={() => void setManual('learned')}
            className="inline-flex min-h-11 items-center text-xs font-medium text-stone-500 underline-offset-2 hover:text-emerald-700 hover:underline sm:min-h-0 dark:text-stone-400 dark:hover:text-emerald-400"
          >
            {pick(lang, UI.markLearned)}
          </button>
        )
      )}
      {done.manual && (
        <button
          type="button"
          onClick={() => void setManual(null)}
          className="inline-flex min-h-11 items-center text-xs text-stone-400 hover:text-stone-600 sm:min-h-0 dark:hover:text-stone-200"
          title={pick(lang, UI.clearManual)}
        >
          ↺ {pick(lang, UI.auto)}
        </button>
      )}
    </>
  );
}
