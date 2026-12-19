import type { Attempt } from '../../lib/store';
import { probeResults, type ProbeFamily } from '../../lib/probes';
import { pick, type ExplainLang } from '../../lib/prefs';

/**
 * What the delayed probes showed — the one line on Fortschritt that speaks to *retention*.
 *
 * Attempts, streaks and immediate accuracy are engagement and performance-during-practice;
 * they are inflated by the material being fresh. A probe is the same competence, a real
 * interval later, in a task the learner had not seen. It is deliberately not folded into the
 * accuracy figures — averaging it with practice would hide exactly the gap it exists to expose.
 *
 * The page shows the count and nothing else; the stage schedule belongs to the session. Topics
 * with a failed check sit behind a fold as plain links, one per topic, the most recent
 * failure first, so the learner can go and practise them.
 */
export interface ProbeFamilyLabel {
  setId: string;
  title_de: string;
}

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md).
    `{…}` placeholders are replaced by the caller. */
const UI = {
  summary: {
    en: 'Held after a pause: {held} of {total}',
    ru: 'Удержалось после перерыва: {held} из {total}',
    uk: 'Втрималося після перерви: {held} із {total}',
    de: 'Nach einer Pause noch gewusst: {held} von {total}',
  },
  fold: {
    en: 'Topics to practise ({n})',
    ru: 'Темы для повторения ({n})',
    uk: 'Теми для повторення ({n})',
    de: 'Themen zum Üben ({n})',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

interface Props {
  families: ProbeFamily[];
  labels: Record<string, string>;
  topicPaths: Record<string, string>;
  attempts: Attempt[];
  lang: ExplainLang;
}

export function ProbeResults({ families, labels, topicPaths, attempts, lang }: Props) {
  const results = probeResults(families, attempts).filter((r) => r.taken.length > 0);
  if (results.length === 0) return null;

  const answered = results.flatMap((r) => r.taken);
  const held = answered.filter((x) => x.correct).length;
  const lastFailure = (r: (typeof results)[number]) =>
    Math.max(0, ...r.taken.filter((x) => !x.correct).map((x) => x.ts));
  // One row per topic, its most recent failure: two families of one topic would be two
  // links to the same page.
  const seenTopics = new Set<string>();
  const failed = results
    .filter((r) => r.taken.some((x) => !x.correct))
    .sort((a, b) => lastFailure(b) - lastFailure(a))
    .filter((r) => !seenTopics.has(r.family.topicId) && seenTopics.add(r.family.topicId));

  return (
    <section className="rounded-lg border border-stone-200 bg-white px-6 py-4 dark:border-stone-700 dark:bg-stone-800">
      <p className="text-sm text-stone-600 dark:text-stone-300">
        {pick(lang, UI.summary)
          .replace('{held}', String(held))
          .replace('{total}', String(answered.length))}
      </p>
      {failed.length > 0 && (
        <details className="group mt-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-stone-500 hover:text-amber-700 dark:text-stone-400 dark:hover:text-amber-400 sm:min-h-0">
            <span aria-hidden className="text-xs transition-transform group-open:rotate-90">
              ▸
            </span>
            {pick(lang, UI.fold).replace('{n}', String(failed.length))}
          </summary>
          <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {failed.map((r) => {
              const path = topicPaths[r.family.topicId];
              const title = labels[r.family.setId] ?? r.family.topicId;
              return (
                <li key={r.family.topicId} lang="de" className="min-w-0 py-1">
                  {path ? (
                    <a
                      href={path}
                      className="inline-flex min-h-11 items-center font-medium sm:min-h-0 hover:text-amber-700 hover:underline dark:hover:text-amber-400"
                    >
                      {title}
                    </a>
                  ) : (
                    <span className="font-medium">{title}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}
