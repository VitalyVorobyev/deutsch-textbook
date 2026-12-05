/** Pure rollups over cumulative checkpoint attempts (`role: checkpoint` sets). */
import type { Attempt } from './store';
import { attemptScore, isVerifiedEvidence } from './scoring';
import { levelPathDone, type TopicContext, type TopicNode } from './mastery';

/** What the rollup needs to know about a checkpoint item (from the set's YAML). */
export interface CheckpointItemRef {
  id: string;
  type: string;
  outcomes: string[];
}

/** The minimum a surface needs to link to a checkpoint (see getCheckpoints()). */
export interface CheckpointRef {
  setId: string;
  level: string;
  path: string;
  title: string;
  /** current content contract; legacy attempts count by stable item id */
  items: readonly { id: string }[];
}

/**
 * Every current item id has an attempt. **Exported because it is the one rule**: a checkpoint
 * that grew (A2 went from 20 to 22 items) is due again, and every surface that draws one has
 * to agree. The Lernpfad card used to show a ✓ on the mere existence of a summary — true when
 * "attempted at all" meant "done", and wrong the moment the set could grow underneath it, which
 * left Heute reoffering a checkpoint the Lernpfad had already ticked off.
 */
export function checkpointCovered(
  checkpoint: Pick<CheckpointRef, 'setId' | 'items'>,
  attempts: readonly Attempt[],
): boolean {
  const attempted = new Set(
    attempts
      .filter((attempt) => attempt.setId === checkpoint.setId)
      .map((attempt) => attempt.itemId),
  );
  return checkpoint.items.every((item) => attempted.has(item.id));
}

/**
 * The checkpoint to offer the learner right now: the **lowest** level whose
 * lessons are all behind them (`levelPathDone`) and whose current item ids have not
 * all been attempted. Lowest wins so that a learner who finished A2 without completing
 * the A1 checkpoint is not sent past it.
 */
export function dueCheckpoint<T extends CheckpointRef>(
  checkpoints: T[],
  nodes: TopicNode[],
  ctx: TopicContext,
): T | undefined {
  return [...checkpoints]
    .sort((a, b) => a.level.localeCompare(b.level))
    .find(
      (checkpoint) =>
        levelPathDone(checkpoint.level, nodes, ctx) && !checkpointCovered(checkpoint, ctx.attempts),
    );
}

/**
 * The earlier-level checkpoint whose current items are still incomplete, if there is one.
 *
 * `dueCheckpoint` already refuses to *offer* A2 while A1 is unstarted, but every surface
 * that renders a checkpoint has to agree with it. The Lernpfad used to decide each card
 * on its own level's `levelRemaining`, so a learner who finished A2's lessons would see
 * the A2 checkpoint invitingly ready while the A1 one sat unopened — the two screens
 * would have disagreed about what to do next, which is precisely what one suggestion
 * function is supposed to prevent.
 */
export function blockedByEarlier<T extends CheckpointRef>(
  checkpoint: T,
  checkpoints: T[],
  ctx: TopicContext,
): T | undefined {
  return [...checkpoints]
    .sort((a, b) => a.level.localeCompare(b.level))
    .find((other) => other.level < checkpoint.level && !checkpointCovered(other, ctx.attempts));
}

/**
 * The latest **verified** attempt on each item of one set, keyed by item id.
 *
 * "A retake replaces the old result, it never averages" is the rule both whole-level
 * assessments are scored by, and it has to mean the same thing on the checkpoint screen
 * and the placement screen — a learner who answered an item twice must not see one
 * number here and another there. Shared rather than reimplemented for that reason.
 *
 * Practice evidence (`write`, `speak`) is dropped: it is unverified by construction and
 * scoring it would let an unscorable answer count toward a verdict.
 */
export function latestVerifiedByItem(
  attempts: readonly Attempt[],
  setId: string,
): Map<string, Attempt> {
  const latest = new Map<string, Attempt>();
  for (const attempt of attempts) {
    if (attempt.setId !== setId || !isVerifiedEvidence(attempt)) continue;
    const previous = latest.get(attempt.itemId);
    if (!previous || attempt.ts >= previous.ts) latest.set(attempt.itemId, attempt);
  }
  return latest;
}

export interface CheckpointOutcomeResult {
  outcome: string;
  /** parts-weighted score summed over this outcome's answered items */
  score: number;
  /** items referencing this outcome that have a verified attempt */
  answered: number;
  /** items referencing this outcome overall */
  items: number;
}

export interface CheckpointModeGroup {
  mode: string;
  outcomes: CheckpointOutcomeResult[];
}

export interface CheckpointSummary {
  /** scorable items answered so far (write items log practice evidence and are never scored) */
  answered: number;
  /** scorable items in the set */
  total: number;
  /** parts-weighted correct total across the latest attempt of each answered item */
  score: number;
  /** timestamp of the most recent attempt on the set */
  lastTs: number;
  byMode: CheckpointModeGroup[];
}

const MODE_ORDER = ['listening', 'reading', 'writing', 'spoken-production', 'spoken-interaction'];

/**
 * Roll up checkpoint attempts: the latest verified attempt per item wins (a
 * retake replaces the old result, it never averages), open `write`/`speak` items count as
 * taken but never as score, and outcomes group by CEFR mode for the results
 * panel. Returns null while the checkpoint has never been attempted at all.
 */
export function checkpointOutcomeResults(
  items: CheckpointItemRef[],
  attempts: Attempt[],
  setId: string,
  outcomeModes: Record<string, string> = {},
): CheckpointSummary | null {
  const own = attempts.filter((a) => a.setId === setId);
  if (own.length === 0) return null;

  const latest = latestVerifiedByItem(attempts, setId);

  const scorable = items.filter((item) => item.type !== 'write' && item.type !== 'speak');
  const perOutcome = new Map<string, CheckpointOutcomeResult>();
  let answered = 0;
  let score = 0;
  for (const item of scorable) {
    for (const outcome of item.outcomes) {
      const row = perOutcome.get(outcome) ?? { outcome, score: 0, answered: 0, items: 0 };
      row.items++;
      perOutcome.set(outcome, row);
    }
    const attempt = latest.get(item.id);
    if (!attempt) continue;
    answered++;
    const s = attemptScore(attempt);
    score += s;
    for (const outcome of item.outcomes) {
      const row = perOutcome.get(outcome)!;
      row.answered++;
      row.score += s;
    }
  }

  const byMode: CheckpointModeGroup[] = [];
  for (const mode of MODE_ORDER) {
    const outcomes = [...perOutcome.values()].filter((row) => outcomeModes[row.outcome] === mode);
    if (outcomes.length) byMode.push({ mode, outcomes });
  }

  return {
    answered,
    total: scorable.length,
    score,
    lastTs: Math.max(...own.map((a) => a.ts)),
    byMode,
  };
}
