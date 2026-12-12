/**
 * The finished exam runs of the active profile, as both Prüfung islands read and keep them
 * (ADR 0028). A run is written through the journal like every other piece of progress, and shown
 * at once from local state, so the history never waits on the commit.
 *
 * The read follows the store's rules for every progress surface: timed retries, and an empty list
 * on a profile that has kept a run before is a stalled read, never "no history" (ADR 0006).
 */
import { useCallback, useEffect, useState } from 'react';
import { mergeExamRuns, type ExamRun } from '../../lib/exam-runs';
import { getExamRuns, withReadRetry } from '../../lib/store';
import { hasSeenData, logExamRunDurably } from '../../lib/write-journal';

export interface ExamRunsState {
  /** null while the first read is under way */
  runs: ExamRun[] | null;
  /** the read stalled, rejected, or came back implausibly empty */
  failed: boolean;
  retry: () => void;
  /** Keep one finished run (or its self-assessment): shown now, journaled, then committed. */
  keep: (run: ExamRun) => void;
  /** Show runs another writer has already committed (the one-time import). */
  show: (runs: ExamRun[]) => void;
}

export function useExamRuns(surface: string): ExamRunsState {
  const [runs, setRuns] = useState<ExamRun[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    void withReadRetry(getExamRuns, { surface }).then(
      (stored) => {
        if (!live) return;
        if (stored.length === 0 && hasSeenData('exam-runs')) {
          setFailed(true);
          return;
        }
        setFailed(false);
        // A run kept while the read was under way stays: the merge is a union by id.
        setRuns((current) => mergeExamRuns(stored, current ?? []));
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [surface, round]);

  const keep = useCallback((run: ExamRun) => {
    setRuns((current) => mergeExamRuns(current ?? [], [run]));
    void logExamRunDurably(run);
  }, []);

  const show = useCallback((more: ExamRun[]) => {
    setRuns((current) => mergeExamRuns(current ?? [], more));
  }, []);

  const retry = useCallback(() => {
    setFailed(false);
    setRound((r) => r + 1);
  }, []);

  return { runs, failed, retry, keep, show };
}
