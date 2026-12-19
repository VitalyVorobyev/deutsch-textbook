import type { AtlasGroup, CurriculumStrand, Outcome } from '@da/schema';
import type { Completion } from '../../lib/mastery';
import { groupBreadcrumb } from '../../lib/atlas';
import { pick, type ExplainLang } from '../../lib/prefs';
import { t, type StringKey } from '../../lib/strings';
import { useUiLang } from '../hooks';
import { TierBadge } from '../topic/TierBadge';
import type { CourseTopic } from './course';

/** Chrome keys for the strand names. */
export const STRAND_KEYS: Record<CurriculumStrand, StringKey> = {
  foundations: 'strand.foundations',
  grammar: 'strand.grammar',
  communication: 'strand.communication',
  vocabulary: 'strand.vocabulary',
};

interface TopicDetailProps {
  topic: CourseTopic;
  topics: CourseTopic[];
  groups: AtlasGroup[];
  completion?: Completion;
  lang: ExplainLang;
  isGoal: boolean;
  onGoal: (id?: string) => Promise<void>;
}

/** A topic's place in the atlas: outcomes, and what it needs / feeds / deepens. */
export function TopicDetail({
  topic,
  topics,
  groups,
  completion,
  lang,
  isGoal,
  onGoal,
}: TopicDetailProps) {
  const uiLang = useUiLang();
  const prereqs = topic.prerequisites
    .map((id) => topics.find((candidate) => candidate.id === id))
    .filter((candidate): candidate is CourseTopic => !!candidate);
  const unlocks = topics.filter((t: CourseTopic) => t.prerequisites.includes(topic.id));
  const bases = topic.deepens
    .map((id) => topics.find((candidate) => candidate.id === id))
    .filter((candidate): candidate is CourseTopic => !!candidate);
  const deepenedBy = topics.filter((candidate) => candidate.deepens.includes(topic.id));
  const related = topic.related
    .map((id) => topics.find((candidate) => candidate.id === id))
    .filter((candidate): candidate is CourseTopic => !!candidate);
  const breadcrumb = groupBreadcrumb(topic.group, groups);
  return (
    <aside className="px-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-stone-400">
          {topic.level} · {t(STRAND_KEYS[topic.strand], uiLang)}
        </span>
        <TierBadge tier={completion?.tier ?? 'untouched'} />
      </div>
      <p className="mt-2 text-xs text-stone-400">
        {breadcrumb.map((part) => part.title_de).join(' › ')}
      </p>
      <h2 className="mt-2 text-xl font-bold">{topic.title_de}</h2>
      <p className="mt-1 text-sm text-stone-500">
        {/* Under de the German title is the title: no gloss beneath it. */}
        {pick(lang, { en: topic.title_en, ru: topic.title_ru, uk: topic.title_uk, de: '' })}
      </p>
      <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-stone-600 dark:text-stone-300">
        {topic.outcomes.map((o: Outcome) => (
          <li key={o.id}>{pick(lang, o)}</li>
        ))}
      </ul>
      <div className="mt-5 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
        <RelationSummary label={t('topics.relPrereqs', uiLang)} topics={prereqs} />
        <RelationSummary label={t('topics.relUnlocks', uiLang)} topics={unlocks} />
        <RelationSummary label={t('topics.relDeepens', uiLang)} topics={bases} />
        <RelationSummary label={t('topics.relDeepenedBy', uiLang)} topics={deepenedBy} />
        <RelationSummary label={t('topics.relRelated', uiLang)} topics={related} />
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <a
          href={topic.path}
          className="rounded-md bg-amber-600 px-3 py-2 text-sm font-semibold text-white"
        >
          {t('topics.openTopic', uiLang)}
        </a>
        {!isGoal && (
          <button
            onClick={() => void onGoal(topic.id)}
            className="rounded-md border border-stone-300 px-3 py-2 text-sm font-semibold dark:border-stone-600"
          >
            {t('topics.setGoal', uiLang)}
          </button>
        )}
      </div>
    </aside>
  );
}

export function RelationSummary({ label, topics }: { label: string; topics: CourseTopic[] }) {
  const uiLang = useUiLang();
  return (
    <div className="mt-4 text-sm">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-400">{label}</h3>
      {topics.length ? (
        <ul className="mt-1 space-y-1">
          {topics.map((topic) => (
            <li key={topic.id}>
              <a
                href={topic.path}
                className="font-medium text-stone-700 hover:text-amber-700 hover:underline focus-visible:outline-2 focus-visible:outline-amber-500 dark:text-stone-200 dark:hover:text-amber-300"
              >
                {topic.title_de}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-stone-400">{t('topics.none', uiLang)}</p>
      )}
    </div>
  );
}

export function Filter<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<readonly [T, string]>;
}) {
  return (
    <label className="text-sm font-medium text-stone-500">
      {label}{' '}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="ml-2 min-h-11 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-stone-800 sm:min-h-0 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
      >
        {options.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
