import type { CheckpointSummary } from '../../lib/checkpoint';
import { EXPLAIN_LOCALE, pick, type ExplainLang } from '../../lib/prefs';
import type { PathCheckpoint } from './course';

/** One level checkpoint's state, as the Themen list's level heading shows it. */
export interface CheckpointState {
  checkpoint: PathCheckpoint;
  /** lessons of the level not yet behind the learner (`levelRemaining`) */
  remaining: number;
  summary: CheckpointSummary | null;
  /** `checkpointCovered` — the rule Heute's `dueCheckpoint` asks too */
  covered: boolean;
  /** a lower checkpoint still open, which comes first */
  blockedBy?: PathCheckpoint;
}

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md).
    `{…}` placeholders are replaced by the caller. */
const UI = {
  result: {
    en: 'Latest result: {pct}% · {answered}/{total} tasks · {when}',
    ru: 'Последний результат: {pct}% · задания: {answered}/{total} · {when}',
    uk: 'Останній результат: {pct}% · завдання: {answered}/{total} · {when}',
    de: 'Letztes Ergebnis: {pct} % · Aufgaben: {answered}/{total} · {when}',
  },
  retake: { en: 'Retake →', ru: 'Ещё раз →', uk: 'Ще раз →', de: 'Noch einmal →' },
  blockedBy: {
    en: 'take {title} first',
    ru: 'сначала «{title}»',
    uk: 'спершу «{title}»',
    de: 'zuerst „{title}“',
  },
  openAnyway: {
    en: 'Open anyway',
    ru: 'Всё равно открыть',
    uk: 'Однаково відкрити',
    de: 'Trotzdem öffnen',
  },
  newTasks: {
    en: 'new tasks: {answered} of {total} done',
    ru: 'новые задания: выполнено {answered} из {total}',
    uk: 'нові завдання: виконано {answered} із {total}',
    de: 'neue Aufgaben: {answered} von {total} erledigt',
  },
  continueArrow: { en: 'Continue →', ru: 'Продолжить →', uk: 'Продовжити →', de: 'Weiter →' },
  allLessonsDone: {
    en: 'all lessons done',
    ru: 'все уроки пройдены',
    uk: 'усі уроки пройдено',
    de: 'alle Lektionen erledigt',
  },
  startArrow: { en: 'Start →', ru: 'Начать →', uk: 'Почати →', de: 'Starten →' },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

/** Russian and Ukrainian need three plural forms where English and German need two, so a flat
    `{n}` template cannot carry it. */
function lessonsToGo(n: number, lang: ExplainLang): string {
  const ru = { one: 'урок', few: 'урока', many: 'уроков', other: 'урока' } as const;
  const uk = { one: 'урок', few: 'уроки', many: 'уроків', other: 'уроку' } as const;
  const ruForm = new Intl.PluralRules('ru').select(n) as keyof typeof ru;
  const ukForm = new Intl.PluralRules('uk').select(n) as keyof typeof uk;
  return pick(lang, {
    en: `${n} lesson${n === 1 ? '' : 's'} to go`,
    ru: `ещё ${n} ${ru[ruForm] ?? ru.many}`,
    uk: `ще ${n} ${uk[ukForm] ?? uk.many}`,
    de: `noch ${n} ${n === 1 ? 'Lektion' : 'Lektionen'}`,
  });
}

const LINK =
  'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap font-semibold hover:underline sm:min-h-0';

/**
 * A level checkpoint in one quiet line: done (with a retake), waiting on lessons or on a lower
 * checkpoint (with a way in anyway), grown since the last attempt, or ready. The order of the
 * branches is the agreement with Heute: `dueCheckpoint` offers the *lowest* incomplete checkpoint,
 * so a half-finished A2 whose A1 is still open shows as waiting, never as a live "Continue →".
 * A covered checkpoint needs no such gate — it is done, and saying so cannot mislead.
 */
export function CheckpointRow({ state, lang }: { state: CheckpointState; lang: ExplainLang }) {
  const { checkpoint, remaining, summary, covered, blockedBy } = state;

  let status: string;
  let action: string;
  let tone: 'done' | 'waiting' | 'due';
  let tooltip: string | undefined;
  if (summary && covered) {
    const pct = summary.total ? Math.round((summary.score / summary.total) * 100) : 0;
    status = `✓ ${pct}%`;
    action = pick(lang, UI.retake);
    tone = 'done';
    tooltip = pick(lang, UI.result)
      .replace('{pct}', String(pct))
      .replace('{answered}', String(summary.answered))
      .replace('{total}', String(summary.total))
      .replace('{when}', new Date(summary.lastTs).toLocaleDateString(EXPLAIN_LOCALE[lang]));
  } else if (remaining > 0 || blockedBy) {
    status =
      remaining > 0
        ? lessonsToGo(remaining, lang)
        : pick(lang, UI.blockedBy).replace('{title}', blockedBy!.title);
    action = pick(lang, UI.openAnyway);
    tone = 'waiting';
  } else if (summary) {
    status = pick(lang, UI.newTasks)
      .replace('{answered}', String(summary.answered))
      .replace('{total}', String(summary.total));
    action = pick(lang, UI.continueArrow);
    tone = 'due';
  } else {
    status = pick(lang, UI.allLessonsDone);
    action = pick(lang, UI.startArrow);
    tone = 'due';
  }

  return (
    <p
      className="flex flex-wrap items-baseline gap-x-2 text-xs text-stone-500 dark:text-stone-400"
      title={tooltip}
    >
      <span lang="de" className="font-medium text-stone-600 dark:text-stone-300">
        {checkpoint.title}
      </span>
      <span
        className={
          tone === 'done'
            ? 'text-emerald-700 dark:text-emerald-400'
            : tone === 'due'
              ? 'text-amber-800 dark:text-amber-300'
              : undefined
        }
      >
        {status}
      </span>
      <a
        href={checkpoint.path}
        className={`${LINK} ${tone === 'waiting' ? 'font-medium text-stone-400 hover:text-amber-700 dark:hover:text-amber-300' : 'text-amber-700 dark:text-amber-400'}`}
      >
        {action}
      </a>
    </p>
  );
}
