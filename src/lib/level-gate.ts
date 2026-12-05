/**
 * The level gate on automatically dealt material: nothing from a CEFR level the learner has not
 * reached is dealt fresh — no new card (`eligibleFreshCards`), no training item
 * (`eligibleTrainingSets`), no delayed probe (`familiesWithinReach`). Graded cards stay due.
 *
 * **A level is reached by an act of the learner's, never by a visit.** The first level is always
 * open. Any later level opens when
 *  - the previous level's checkpoint is covered (every current item attempted — the one rule,
 *    `checkpointCovered`), or
 *  - a topic of that level is behind the learner (`pathDone`: its lesson completed on its page,
 *    self-rated learned, mastered, or placed out of), or
 *  - the learner's goal route has its next topic there.
 *
 * Neither `readAt` nor a plain attempt counts. A topic page marks itself read on mount, so one
 * look at a B2 page used to open B2's deck and sets, and once the daily session had dealt B2
 * items, the attempts it logged kept them open by themselves. Nor does the next lesson's level:
 * a learner who has finished every B1 lesson stands at B2's door, and finishing the B1 path is
 * not yet having started B2.
 */
import { LEVELS, type Level } from '@da/schema';
import { checkpointCovered } from './checkpoint';
import { pathDone, recommendedForGoal, type TopicContext, type TopicNode } from './mastery';

/** A level checkpoint, reduced to what the gate reads: covering it opens the next level. */
export interface LevelDoor {
  /** the checkpoint's own level — covering it opens the level after this one */
  level: string;
  setId: string;
  items: readonly { id: string }[];
}

export interface LevelGateInput {
  spine: string[];
  nodes: TopicNode[];
  /** every level checkpoint in the content */
  doors: readonly LevelDoor[];
  goal?: { topicId?: string };
}

/** -1 for a level that is not a CEFR level, which the gate reads as "no opinion". */
function levelRank(level: string | undefined): number {
  return typeof level === 'string' ? LEVELS.indexOf(level.toUpperCase() as Level) : -1;
}

/**
 * The highest level the learner has reached (see the module comment). `undefined` — no gate —
 * only when there are no topics to reason about.
 */
export function reachedLevel(gate: LevelGateInput, ctx: TopicContext): string | undefined {
  const { spine, nodes, doors, goal } = gate;
  if (nodes.length === 0) return undefined;
  let best = 0;
  for (const node of nodes) {
    const rank = levelRank(node.level);
    if (rank > best && pathDone(node, ctx)) best = rank;
  }
  for (const door of doors) {
    const opens = Math.min(levelRank(door.level) + 1, LEVELS.length - 1);
    if (opens > best && levelRank(door.level) >= 0 && checkpointCovered(door, ctx.attempts))
      best = opens;
  }
  if (goal?.topicId) {
    const next = recommendedForGoal(goal.topicId, spine, nodes, ctx);
    best = Math.max(best, levelRank(next?.level));
  }
  return LEVELS[best];
}

/** Is `level` above the reached level? Unknown levels and an absent gate never are. */
export function aboveReachedLevel(level: string | undefined, reached: string | undefined): boolean {
  if (reached === undefined) return false;
  const rank = levelRank(level);
  return rank >= 0 && rank > levelRank(reached);
}

/**
 * Probe families whose topic is within reach. A probe re-tests what the learner practised, and
 * the practice behind one above the reached level was dealt before the level was open — so it
 * waits with the level. Its attempts stay logged; it comes due again once the level opens.
 */
export function familiesWithinReach<F extends { topicId: string }>(
  families: readonly F[],
  nodes: readonly TopicNode[],
  reached: string | undefined,
): F[] {
  const levelOf = new Map(nodes.map((n) => [n.id, n.level]));
  return families.filter((f) => !aboveReachedLevel(levelOf.get(f.topicId), reached));
}
