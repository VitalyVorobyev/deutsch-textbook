/**
 * Finished exam runs on the Prüfung pages — the official Goethe sets and the course's own
 * exam-format sets — as learner state that travels in the snapshot (ADR 0028).
 *
 * A run is calibration, never evidence of mastery (ADR 0003): nothing here feeds the SRS, the
 * tiers, the probes or the weakness signal. An own-set run's answers are ordinary attempts in the
 * attempt log already; the run only remembers that the module was sat through, its score, and
 * what was given on each item it got wrong, so a later look can show the mistakes.
 *
 * A record holds what the learner produced and the scores, and nothing of the official material:
 * an official run keeps the marks on the answer sheet, the text the learner wrote and the set's
 * id, level and title. The tasks, the recordings and the answer key stay in the local manifest
 * (ADR 0009), so reviewing an official run's items needs the materials on the device.
 *
 * Pure: React islands and the store import it.
 */
import { z } from 'zod';
import type { ExamModuleId, ExamRunRecord } from './exam-sim';

/** A finished run of one module of an official set: the simulator's record, with its identity. */
export interface GoetheExamRun extends ExamRunRecord {
  kind: 'goethe';
  /** `goetheRunId` — the same run imported or recorded twice has one id. */
  id: string;
  /** The set's level (`a1`…), so the run shows on its level page without the manifest. */
  level?: string;
  /** The set's title as the manifest names it, for the same reason. */
  setTitle?: string;
  /** When the run was changed after it finished (the self-assessment); absent = never. */
  patchedAt?: number;
}

/** One item of an own-set run that was not fully right, with what the learner gave. */
export interface OwnRunMistake {
  itemId: string;
  /** The item revision the learner answered, as the attempt log records it. */
  revision?: number;
  given: string;
  /** The item's share of a point: a partly right multi-part answer keeps its part. */
  score: number;
}

/** A finished module of the course's own exam-format sets (`a2/pruefung-a2-2-lesen`). */
export interface OwnExamRun {
  kind: 'own';
  /** `ownRunId` */
  id: string;
  setId: string;
  /** Epoch ms of the run's first answer. */
  startedAt: number;
  /** Epoch ms of its last answer: the moment the module was finished. */
  finishedAt: number;
  /** Points over the verified items, parts-weighted as the set's own result card counts them. */
  score: number;
  /** How many verified items the module has. */
  scoreMax: number;
  /** Items answered as unverified practice (open writing and speaking): never scored. */
  practice: number;
  /** Every verified item not fully right, in set order. */
  mistakes: OwnRunMistake[];
}

export type ExamRun = GoetheExamRun | OwnExamRun;

/**
 * The newest runs kept, across both kinds. The device-local history this replaces kept 200
 * official runs; the own sets add twelve modules per level, so the cap is larger, and still a few
 * hundred kilobytes at most before gzip.
 */
export const EXAM_RUNS_LIMIT = 300;

export const goetheRunId = (run: Pick<ExamRunRecord, 'setId' | 'module' | 'startedAt'>): string =>
  `goethe:${run.setId}:${run.module}:${run.startedAt}`;

export const ownRunId = (setId: string, startedAt: number): string => `own:${setId}@${startedAt}`;

/** When a run finished, in epoch ms; an unreadable official timestamp sorts first. */
export const runFinishedAt = (run: ExamRun): number =>
  run.kind === 'own' ? run.finishedAt : Date.parse(run.finishedAt) || 0;

const patchedAt = (run: ExamRun): number => (run.kind === 'goethe' ? (run.patchedAt ?? 0) : 0);

/**
 * Union of two run lists by id. A run is written once when it finishes; the one later change is
 * the self-assessment of an official Schreiben run, which carries `patchedAt`, so the copy with
 * the later patch wins over the one without, in either merge direction. Ordered by finishing
 * time, then id, and capped to the newest `EXAM_RUNS_LIMIT`.
 */
export function mergeExamRuns(a: readonly ExamRun[], b: readonly ExamRun[]): ExamRun[] {
  const byId = new Map<string, ExamRun>();
  for (const run of [...a, ...b]) {
    const seen = byId.get(run.id);
    if (!seen || patchedAt(run) > patchedAt(seen)) byId.set(run.id, run);
  }
  return [...byId.values()]
    .sort((x, y) => runFinishedAt(x) - runFinishedAt(y) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
    .slice(-EXAM_RUNS_LIMIT);
}

// ---------------------------------------------------------------------------
// The record's schema: the snapshot validates against it, and so does the one-time import of the
// device-local history, which skips a row that fails instead of rejecting the whole list.
// ---------------------------------------------------------------------------

const moduleSchema = z.enum(['hoeren', 'lesen', 'schreiben', 'sprechen']);

export const goetheExamRunSchema = z.object({
  kind: z.literal('goethe'),
  id: z.string().min(1),
  setId: z.string().min(1),
  module: moduleSchema,
  mode: z.enum(['pruefung', 'ueben']),
  startedAt: z.string().min(1),
  finishedAt: z.string().min(1),
  raw: z.number().min(0),
  rawMax: z.number().min(0),
  scaled: z.number().min(0),
  scaledMax: z.number().min(0),
  answers: z.record(z.string(), z.string().nullable()),
  texts: z.record(z.string(), z.string()).optional(),
  selfScore: z.number().min(0).optional(),
  selfScoreMax: z.number().min(0).optional(),
  level: z.string().min(1).optional(),
  setTitle: z.string().min(1).optional(),
  patchedAt: z.number().optional(),
});

export const ownExamRunSchema = z.object({
  kind: z.literal('own'),
  id: z.string().min(1),
  setId: z.string().min(1),
  startedAt: z.number(),
  finishedAt: z.number(),
  score: z.number().min(0),
  scoreMax: z.number().int().min(0),
  practice: z.number().int().min(0),
  mistakes: z.array(
    z.object({
      itemId: z.string().min(1),
      revision: z.number().int().min(1).optional(),
      given: z.string(),
      score: z.number().min(0).max(1),
    }),
  ),
});

export const examRunSchema = z.discriminatedUnion('kind', [goetheExamRunSchema, ownExamRunSchema]);

// ---------------------------------------------------------------------------
// Official runs
// ---------------------------------------------------------------------------

/** What the manifest says about a set, when the materials are on the device. */
export interface SetFacts {
  level: string;
  title: string;
}

/** A finished official run as it is kept: the simulator's record, its id, level and title. */
export function goetheRun(record: ExamRunRecord, set?: SetFacts): GoetheExamRun {
  const { setId, module, mode, startedAt, finishedAt, raw, rawMax, scaled, scaledMax } = record;
  return {
    kind: 'goethe',
    id: goetheRunId(record),
    setId,
    module,
    mode,
    startedAt,
    finishedAt,
    raw,
    rawMax,
    scaled,
    scaledMax,
    answers: record.answers,
    ...(record.texts ? { texts: record.texts } : {}),
    ...(record.selfScore !== undefined ? { selfScore: record.selfScore } : {}),
    ...(record.selfScoreMax !== undefined ? { selfScoreMax: record.selfScoreMax } : {}),
    ...(set ? { level: set.level, setTitle: set.title } : {}),
  };
}

/** The self-assessment attached to a kept run: a new copy that wins every later merge. */
export const withSelfScore = (
  run: GoetheExamRun,
  selfScore: number,
  selfScoreMax: number,
  now = Date.now(),
): GoetheExamRun => ({ ...run, selfScore, selfScoreMax, patchedAt: now });

const goetheRuns = (runs: readonly ExamRun[]): GoetheExamRun[] =>
  runs.filter((run): run is GoetheExamRun => run.kind === 'goethe');

/** Earlier finished runs of this set+module, oldest first — the repeat warning reads this. */
export const goetheRunsOf = (
  runs: readonly ExamRun[],
  setId: string,
  module: ExamModuleId,
): GoetheExamRun[] => goetheRuns(runs).filter((r) => r.setId === setId && r.module === module);

/**
 * The official runs a level page shows, oldest first; every one when no level is given. A run kept
 * without its level (imported where the manifest no longer had its set) shows on every level page
 * rather than on none.
 */
export const goetheRunsOfLevel = (runs: readonly ExamRun[], level?: string): GoetheExamRun[] =>
  goetheRuns(runs).filter((run) => !level || run.level === undefined || run.level === level);

// ---------------------------------------------------------------------------
// The one-time move of the device-local history into the profile store
// ---------------------------------------------------------------------------

/** The key the device-local history lived under; read once, never written again. */
export const LEGACY_EXAM_HISTORY_KEY = 'da:exam-history:v1';
/** Set once the local history is in a profile: the id of the profile it went into. */
export const LEGACY_EXAM_HISTORY_IMPORTED = 'da:exam-history:v1:imported';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Move the device-local official history into the active profile, once per device.
 *
 * Every row that parses becomes a kept run with a deterministic id, so a second import — a
 * failed first one retried, or the same file read by another profile — adds nothing. The marker
 * is written only after `write` resolves, so a stalled store retries at the next visit. The old
 * key is left as it was: nothing writes it any more, and deleting it would gain nothing.
 *
 * Returns the runs handed to `write` (none when the marker was already set).
 */
export async function importLegacyExamHistory(
  storage: StorageLike | null,
  profileId: string,
  setFacts: (setId: string) => SetFacts | undefined,
  write: (runs: ExamRun[]) => Promise<void>,
): Promise<GoetheExamRun[]> {
  if (!storage || storage.getItem(LEGACY_EXAM_HISTORY_IMPORTED) !== null) return [];
  let rows: unknown;
  try {
    rows = JSON.parse(storage.getItem(LEGACY_EXAM_HISTORY_KEY) ?? '[]');
  } catch {
    rows = [];
  }
  const runs = (Array.isArray(rows) ? rows : []).flatMap((row: unknown) => {
    if (typeof row !== 'object' || row === null) return [];
    const record = row as ExamRunRecord;
    if (typeof record.setId !== 'string' || typeof record.startedAt !== 'string') return [];
    const run = goetheRun(record, setFacts(record.setId));
    return goetheExamRunSchema.safeParse(run).success ? [run] : [];
  });
  if (runs.length > 0) await write(runs);
  storage.setItem(LEGACY_EXAM_HISTORY_IMPORTED, profileId);
  return runs;
}

// ---------------------------------------------------------------------------
// Own exam-format sets
// ---------------------------------------------------------------------------

/** One answered item of a finished round, as `ExerciseSet` reports it. */
export interface RoundAnswer {
  itemId: string;
  revision?: number;
  correct: boolean;
  /** `attemptScore` of the answer */
  score: number;
  evidence?: 'verified' | 'practice';
  given?: string;
  ts?: number;
}

/**
 * The run a finished round of an own set makes. "Finished" is the set's own rule: every item was
 * answered in one round, which `ExerciseSet` carries across reloads within the local day and
 * starts over the next day or when the learner tries again — so a half-done module never becomes a run.
 */
export function ownRun(setId: string, answered: readonly RoundAnswer[], now: number): OwnExamRun {
  const verified = answered.filter((a) => a.evidence !== 'practice');
  const times = answered.flatMap((a) => (typeof a.ts === 'number' ? [a.ts] : []));
  const startedAt = times.length > 0 ? Math.min(...times) : now;
  const finishedAt = times.length > 0 ? Math.max(...times) : now;
  return {
    kind: 'own',
    id: ownRunId(setId, startedAt),
    setId,
    startedAt,
    finishedAt,
    score: verified.reduce((sum, a) => sum + a.score, 0),
    scoreMax: verified.length,
    practice: answered.length - verified.length,
    mistakes: verified
      .filter((a) => !a.correct)
      .map((a) => ({
        itemId: a.itemId,
        ...(a.revision !== undefined ? { revision: a.revision } : {}),
        given: a.given ?? '',
        score: a.score,
      })),
  };
}

/** The runs of one own set, newest first. */
export const ownRunsOf = (runs: readonly ExamRun[], setId: string): OwnExamRun[] =>
  runs
    .filter((run): run is OwnExamRun => run.kind === 'own' && run.setId === setId)
    .sort((a, b) => b.finishedAt - a.finishedAt);

/** One mistake of a run, joined to the item as the set holds it today. */
export interface RunMistake<T> {
  mistake: OwnRunMistake;
  /** The item, when the set still has it. */
  item?: T;
  /** The item has a newer revision than the one answered: its task may read differently now. */
  changed: boolean;
}

/** A run's mistakes beside today's items, in set order — what the review screen lists. */
export function runMistakes<T extends { id: string; revision?: number }>(
  run: OwnExamRun,
  items: readonly T[],
): RunMistake<T>[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return run.mistakes.map((mistake) => {
    const item = byId.get(mistake.itemId);
    return {
      mistake,
      ...(item ? { item } : {}),
      changed:
        item !== undefined &&
        mistake.revision !== undefined &&
        item.revision !== undefined &&
        item.revision !== mistake.revision,
    };
  });
}
