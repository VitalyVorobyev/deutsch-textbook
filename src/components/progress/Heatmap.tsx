import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  dailyActivity,
  activeDateSet,
  currentStreak,
  heatmapWeeks,
  parseLocalDate,
} from '../../lib/trends';
import {
  localDateString,
  type Attempt,
  type CardStates,
  type SessionLogEntry,
} from '../../lib/store';
import { EXPLAIN_LOCALE, pick, type ExplainLang } from '../../lib/prefs';
import { useExplainLang } from '../hooks';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  title: { en: 'Activity', ru: 'Активность', uk: 'Активність', de: 'Aktivität' },
  dayStreak: { en: 'day streak', ru: 'дн. подряд', uk: 'дн. поспіль', de: 'T. in Folge' },
  // German counts come after their noun, so one template serves every number without a plural.
  dayCounts: {
    en: '{exercises} exercises, {cards} cards',
    ru: '{exercises} упр., {cards} карт.',
    uk: '{exercises} впр., {cards} карт.',
    de: 'Aufgaben: {exercises}, Karten: {cards}',
  },
  gridLabel: {
    en: 'Activity by day — arrow keys move between days',
    ru: 'Активность по дням — стрелки переходят между днями',
    uk: 'Активність за днями — стрілки переходять між днями',
    de: 'Aktivität nach Tagen — mit den Pfeiltasten von Tag zu Tag',
  },
  older: {
    en: 'Earlier weeks',
    ru: 'Более ранние недели',
    uk: 'Раніші тижні',
    de: 'Frühere Wochen',
  },
  newer: {
    en: 'Later weeks',
    ru: 'Более поздние недели',
    uk: 'Пізніші тижні',
    de: 'Spätere Wochen',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

/** The day a square stands for, in the reader's language: "Mon, 3 November 2026". */
function heatmapDateLabel(date: string, lang: ExplainLang, month: 'long' | 'short'): string {
  return parseLocalDate(date).toLocaleDateString(EXPLAIN_LOCALE[lang], {
    weekday: 'short',
    day: 'numeric',
    month,
    year: 'numeric',
  });
}

const PAGER_BUTTON =
  'min-h-11 min-w-11 rounded text-base leading-4 hover:text-amber-700 disabled:opacity-30 disabled:hover:text-inherit sm:min-h-0 sm:min-w-0 sm:px-2 dark:hover:text-amber-400';

function intensity(total: number): string {
  // The surrounding card is dark:bg-stone-800 — an empty cell painted the same
  // color was indistinguishable from the card background, not "no activity".
  // One step lighter than the card keeps it subtle but visible.
  if (total <= 0) return 'bg-stone-100 dark:bg-stone-700';
  if (total <= 2) return 'bg-emerald-200 dark:bg-emerald-900';
  if (total <= 5) return 'bg-emerald-300 dark:bg-emerald-800';
  if (total <= 10) return 'bg-emerald-400 dark:bg-emerald-600';
  return 'bg-emerald-500 dark:bg-emerald-400';
}

export function Heatmap({
  attempts,
  sessions,
  cards = {},
}: {
  attempts: Attempt[];
  sessions: SessionLogEntry[];
  cards?: CardStates;
}) {
  const lang = useExplainLang();
  const map = useMemo(() => dailyActivity(attempts, sessions, cards), [attempts, sessions, cards]);
  const streak = useMemo(() => currentStreak(activeDateSet(map)), [map]);

  const today = new Date();
  const todayStr = localDateString(today);
  let earliestActive: string | undefined;
  for (const [date, day] of map) {
    if (day.total > 0 && (!earliestActive || date < earliestActive)) earliestActive = date;
  }
  const [requestedPage, setRequestedPage] = useState(0);
  const { weeks, page, pages } = heatmapWeeks(earliestActive, today, requestedPage);
  const firstDay = weeks[0]![0]!;
  const lastDay = weeks[weeks.length - 1]![6]!;
  const rangeText = [firstDay, lastDay < todayStr ? lastDay : todayStr]
    .map((d) =>
      parseLocalDate(d).toLocaleDateString(EXPLAIN_LOCALE[lang], {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    )
    .join(' – ');

  // One tab stop for the whole grid (roving tabindex): today's square, or the one last moved to.
  // The caption under the grid shows the hovered or focused day for sighted users; a screen
  // reader hears the same text as the square's label.
  const past = weeks.flat().filter((date) => date <= todayStr);
  const [focused, setFocused] = useState<string>();
  const [shown, setShown] = useState<string>();
  const cells = useRef(new Map<string, HTMLDivElement>());
  const tabStop = focused && past.includes(focused) ? focused : past[past.length - 1];

  const label = (date: string, month: 'long' | 'short' = 'long') => {
    const day = map.get(date);
    const counts = pick(lang, UI.dayCounts)
      .replace('{exercises}', String(day?.attempts ?? 0))
      .replace('{cards}', String(Math.max(day?.reviewed ?? 0, day?.cardReviews ?? 0)));
    return `${heatmapDateLabel(date, lang, month)}: ${counts}`;
  };

  function move(e: KeyboardEvent<HTMLDivElement>, date: string) {
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[e.key];
    const at = past.indexOf(date);
    let next: string | undefined;
    if (step !== undefined) next = past[at + step];
    else if (e.key === 'Home') next = past[0];
    else if (e.key === 'End') next = past[past.length - 1];
    else return;
    e.preventDefault();
    if (!next) return;
    setFocused(next);
    cells.current.get(next)?.focus();
  }

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-stone-600 dark:text-stone-300">
          {pick(lang, UI.title)}
        </h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          🔥 <span className="font-semibold tabular-nums">{streak}</span> {pick(lang, UI.dayStreak)}
        </p>
      </div>
      <div className="-mx-1 mt-2 overflow-x-auto p-1">
        <div
          className="flex gap-1"
          role="group"
          aria-label={pick(lang, UI.gridLabel)}
          onMouseLeave={() => setShown(focused)}
        >
          {weeks.map((col, wi) => (
            <div key={wi} className="flex flex-col gap-1">
              {col.map((date) => {
                const day = map.get(date);
                if (date > todayStr)
                  return <div key={date} aria-hidden="true" className="h-3 w-3 rounded-sm" />;
                const text = label(date);
                return (
                  <div
                    key={date}
                    ref={(el) => {
                      if (el) cells.current.set(date, el);
                      else cells.current.delete(date);
                    }}
                    role="img"
                    aria-label={text}
                    title={text}
                    tabIndex={date === tabStop ? 0 : -1}
                    onKeyDown={(e) => move(e, date)}
                    onFocus={() => {
                      setFocused(date);
                      setShown(date);
                    }}
                    onBlur={() => setShown(undefined)}
                    onMouseEnter={() => setShown(date)}
                    className={`h-3 w-3 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 ${intensity(day?.total ?? 0)} ${
                      date === shown ? 'ring-1 ring-stone-500 dark:ring-stone-300' : ''
                    }`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1 flex flex-col gap-1">
        {/* One line, there before a day is pointed at: the card keeps its height. The short month
            is what lets the longest day fit a phone. */}
        <p
          aria-hidden="true"
          className="h-4 truncate text-xs text-stone-500 tabular-nums dark:text-stone-400"
        >
          {shown ? label(shown, 'short') : ''}
        </p>
        {pages > 1 && (
          <div className="flex items-center justify-between gap-1 text-xs text-stone-500 sm:self-end dark:text-stone-400">
            <button
              type="button"
              aria-label={pick(lang, UI.older)}
              title={pick(lang, UI.older)}
              disabled={page >= pages - 1}
              onClick={() => setRequestedPage(page + 1)}
              className={PAGER_BUTTON}
            >
              ‹
            </button>
            <span className="tabular-nums" aria-live="polite">
              {rangeText}
            </span>
            <button
              type="button"
              aria-label={pick(lang, UI.newer)}
              title={pick(lang, UI.newer)}
              disabled={page <= 0}
              onClick={() => setRequestedPage(page - 1)}
              className={PAGER_BUTTON}
            >
              ›
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
