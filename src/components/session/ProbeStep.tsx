import { useMemo, useState } from 'react';
import type { DueProbe } from '../../lib/probes';
import { MAX_PROBES_PER_SESSION, PROBE_INTERVALS_DAYS, servedProbes } from '../../lib/probes';
import type { ExerciseItem } from '@da/schema';
import { focusForAttempt, responseModeForItem } from '../../lib/evidence';
import { attemptScore } from '../../lib/scoring';
import { logAttemptDurably } from '../../lib/write-journal';
import { pick } from '../../lib/prefs';
import { t } from '../../lib/strings';
import { useExplainLang, useUiLang } from '../hooks';
import { ItemView } from '../exercises/ExerciseSet';
import { usePlayBudgets } from '../exercises/RecordingPlayer';
import { isLastOnRecording, recordingKeyOf } from '../../lib/recording-run';
import type { ItemResult } from '../exercises/shared';
import type { TrainingSet } from '../training/MixedTraining';

/**
 * The delayed half of the loop: probes that came due today.
 *
 * This runs FIRST in the session, before flashcards and training, and that ordering is
 * the whole point. A probe asks whether a competence survived an interval; answering it
 * after twenty minutes of practice on the same material would measure the practice, not
 * the interval. It has to be the cold-start question.
 *
 * There is no "check your answer first" affordance and no retry — a probe is a
 * measurement, and one the learner can retake on the spot is not one. Feedback still
 * shows afterwards, because withholding the correct answer would waste the single best
 * moment to learn it.
 */
interface Props {
  due: DueProbe[];
  sets: TrainingSet[];
  /**
   * How many of the due probes this visit serves. Defaults to the ordinary session cap
   * (MAX_PROBES_PER_SESSION); the probes-only catch-up run passes MAX_PROBES_PER_CATCHUP.
   */
  cap?: number;
  onFinished: (result: { answered: number; correct: number }) => void;
}

interface Queued {
  setId: string;
  item: ExerciseItem;
  stage: number;
  overdueDays: number;
}

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md).
    `{n}` is replaced by the caller. */
const UI = {
  probeResult: {
    en: '— that is what survived the interval, not what you knew right after the lesson.',
    ru: '— это то, что осталось спустя время, а не сразу после занятия.',
    uk: '— стільки втрималося після перерви, а не одразу після уроку.',
    de: '— so viel ist nach dem Abstand geblieben, nicht direkt nach der Lektion.',
  },
  delayedCheck: {
    en: 'Delayed check',
    ru: 'Проверка через время',
    uk: 'Відкладена перевірка',
    de: 'Abstandsprobe',
  },
  interval: {
    en: '{n}-day interval',
    ru: 'спустя {n} дн.',
    uk: 'через {n} дн.',
    de: 'nach {n} Tagen',
  },
  overdue: { en: ' (+{n} late)', ru: ' (+{n})', uk: ' (+{n})', de: ' (+{n} T. überfällig)' },
  fromMemory: {
    en: 'You have learned this before. Answer from memory — there are no hints.',
    ru: 'Вы это уже проходили. Отвечайте по памяти — подсказок не будет.',
    uk: 'Ви це вже вивчали. Відповідайте з пам’яті — підказок не буде.',
    de: 'Das hast du schon gelernt. Antworte aus dem Gedächtnis — es gibt keine Hinweise.',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

export default function ProbeStep({ due, sets, cap = MAX_PROBES_PER_SESSION, onFinished }: Props) {
  const lang = useExplainLang();
  const uiLang = useUiLang();

  const queue = useMemo<Queued[]>(() => {
    const bySetId = new Map(sets.map((s) => [s.setId, s]));
    return servedProbes(due, cap).flatMap((d) => {
      const item = bySetId.get(d.family.setId)?.items.find((i) => i.id === d.itemId);
      return item
        ? [{ setId: d.family.setId, item, stage: d.stage, overdueDays: d.overdueDays }]
        : [];
    });
  }, [due, sets, cap]);

  const [index, setIndex] = useState(0);
  const [currentDone, setCurrentDone] = useState(false);
  const [answered, setAnswered] = useState<{ correct: boolean; score: number }[]>([]);
  // Two probes on one recording share its plays, and its transcript waits for the second.
  const budgets = usePlayBudgets();
  const recordingKeys = queue.map((q) => recordingKeyOf(q.item));

  const current = queue[index];
  const finished = index >= queue.length;

  function handleResult(result: ItemResult) {
    if (!current) return;
    setCurrentDone(true);
    setAnswered((a) => [...a, { correct: result.correct, score: attemptScore(result) }]);
    void logAttemptDurably({
      setId: current.setId,
      itemId: current.item.id,
      itemType: current.item.type,
      itemRevision: current.item.revision,
      correct: result.correct,
      ...(result.totalParts !== undefined
        ? { correctParts: result.correctParts, totalParts: result.totalParts }
        : {}),
      given: result.given,
      focus: focusForAttempt(current.item, result),
      focusEvidence: result.focusEvidence,
      evidence: result.evidence,
      responseMode: result.responseMode ?? responseModeForItem(current.item),
      outcomes: current.item.outcomes,
      practice: result.practice,
      ts: Date.now(),
    });
  }

  function next() {
    setIndex((i) => i + 1);
    setCurrentDone(false);
  }

  if (queue.length === 0) {
    return (
      <p className="rounded-lg border border-stone-200 bg-white p-6 text-center text-sm text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
        <span lang={uiLang}>{t('session.noProbesDue', uiLang)}</span>
      </p>
    );
  }

  if (finished) {
    const correct = answered.filter((a) => a.correct).length;
    return (
      <div className="rounded-lg border border-stone-200 bg-white p-6 dark:border-stone-700 dark:bg-stone-800">
        <p lang={uiLang} className="font-semibold">
          {t('session.probesDone', uiLang)}
        </p>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
          {correct} / {answered.length} {pick(lang, UI.probeResult)}
        </p>
        <button
          type="button"
          onClick={() => onFinished({ answered: answered.length, correct })}
          className="mt-4 rounded-md bg-amber-600 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-700"
        >
          {t('action.next', uiLang)}
        </button>
      </div>
    );
  }

  const scheduled = PROBE_INTERVALS_DAYS[current!.stage] ?? 0;

  return (
    <div className="rounded-lg border border-stone-200 bg-white p-6 dark:border-stone-700 dark:bg-stone-800">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs uppercase tracking-wide text-stone-400">
          {pick(lang, UI.delayedCheck)} · {index + 1} / {queue.length}
        </p>
        <p className="text-xs text-stone-400">
          {pick(lang, UI.interval).replace('{n}', String(scheduled))}
          {current!.overdueDays > 0 &&
            pick(lang, UI.overdue).replace('{n}', String(current!.overdueDays))}
        </p>
      </div>
      <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">{pick(lang, UI.fromMemory)}</p>

      <div className="mt-5">
        <ItemView
          // Probe item ids are unique only inside their own family, and consecutive
          // queue entries come from different families — so the set id belongs in the key.
          instanceKey={`${current!.setId}::${current!.item.id}`}
          setId={current!.setId}
          item={current!.item}
          lang={lang}
          onResult={handleResult}
          locked={currentDone}
          onNext={next}
          budget={budgets.budgetFor(recordingKeys[index] ?? null)}
          revealOnAnswer={isLastOnRecording(recordingKeys, index)}
          nextLabel={
            index === queue.length - 1 ? t('action.doneArrow', uiLang) : t('action.next', uiLang)
          }
        />
      </div>
    </div>
  );
}
