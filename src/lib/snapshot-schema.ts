import { z } from 'zod';
import { lidOptionKeySchema } from '@da/schema/lid';
import type { ProgressSnapshot } from './store';
import type { LidState } from './lid';
import { migrateCardIds } from './a1-card-id-migration';
import { migrateAttemptSetIds } from './set-id-migration';
import { mergeCards } from './snapshot-merge';
import {
  REPORT_CATEGORIES,
  REPORT_KINDS,
  REPORT_QUOTE_MAX,
  REPORT_TEXT_MAX,
  type LearnerReport,
} from './reports';
import { examRunSchema, type ExamRun } from './exam-runs';
import type { DiscoveryRead } from './discovery-offer';

const criterionSchema = z.enum(['met', 'needs-work']);

// `before`/`after` are legacy: the staged self-assessment that produced them was retired
// (open production is minimal-ceremony now), but imported snapshots still carry them.
const practiceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('writing'),
    draft: z.string(),
    revision: z.string(),
    before: z.array(criterionSchema).optional(),
    after: z.array(criterionSchema).optional(),
  }),
  z.object({
    kind: z.literal('speaking'),
    recorded: z.boolean(),
    before: z.array(criterionSchema).optional(),
    after: z.array(criterionSchema).optional(),
  }),
]);

const attemptSchema = z.object({
  setId: z.string().min(1),
  itemId: z.string().min(1),
  itemType: z.string().min(1),
  itemRevision: z.number().int().min(1).optional(),
  correct: z.boolean(),
  // Deliberately permissive: `sanitizeAttempts()` is the one rule for partial credit, and it
  // strips exactly the malformed shapes history contains (`totalParts: 0`, one field without
  // the other). Enforcing `min(1)` here would reject the whole snapshot at the import boundary
  // before the sanitizer written to normalize it ever runs — losing every unrelated attempt in
  // the file over one bad row.
  correctParts: z.number().optional(),
  totalParts: z.number().optional(),
  given: z.string(),
  focus: z.string().optional(),
  focusEvidence: z.enum(['retained', 'failed', 'unknown']).optional(),
  evidence: z.enum(['verified', 'practice']).optional(),
  responseMode: z
    .enum(['selection', 'writing', 'listening', 'spoken-production', 'spoken-interaction'])
    .optional(),
  outcomes: z.array(z.string()).optional(),
  practice: practiceSchema.optional(),
  // No .finite(): zod 4's z.number() already rejects NaN and ±Infinity.
  ts: z.number(),
});

const cardSchema = z.object({
  due: z.string(),
  stability: z.number(),
  difficulty: z.number(),
  elapsed_days: z.number(),
  scheduled_days: z.number(),
  learning_steps: z.number(),
  reps: z.number(),
  lapses: z.number(),
  state: z.number(),
  last_review: z.string().optional(),
  introducedAt: z.string().optional(),
});

const sessionSchema = z.object({
  date: z.string(),
  reviewed: z.number().nullable(),
  trained: z.number(),
  ts: z.number(),
});

const placementSchema = z.object({
  setId: z.string().min(1),
  at: z.number(),
  score: z.number(),
});

const topicSchema = z.object({
  readAt: z.number().optional(),
  manual: z.enum(['learned', 'reopened']).optional(),
  manualAt: z.number().optional(),
  placement: placementSchema.optional(),
});

const goalSchema = z.object({ topicId: z.string().optional(), setAt: z.number() });

const feedbackSchema = z.object({
  artifactId: z.string().min(1),
  difficulty: z.enum(['too-easy', 'comfortable', 'too-hard']).optional(),
  useful: z.boolean().optional(),
  wantsMore: z.boolean().optional(),
  ts: z.number(),
});

// Leben in Deutschland (ADR 0009): its own key, with the course's card shape reused for the
// question states — the same FSRS record, kept out of `cards` so it never counts as vocabulary.
const lidAnswerSchema = z.object({
  q: z.string().min(1),
  chosen: lidOptionKeySchema.nullable(),
  correct: z.boolean(),
  ts: z.number(),
  mode: z.enum(['practice', 'exam']),
  bank: z.string().min(1),
});

const lidExamSchema = z.object({
  id: z.string().min(1),
  state: z.string().min(1),
  bank: z.string().min(1),
  startedAt: z.number(),
  submittedAt: z.number(),
  items: z.array(z.string().min(1)),
  answers: z.record(z.string(), lidOptionKeySchema.nullable()),
  correct: z.number().int().min(0),
  timedOut: z.boolean(),
});

export const lidStateSchema = z.object({
  cards: z.record(z.string(), cardSchema),
  answers: z.array(lidAnswerSchema),
  exams: z.array(lidExamSchema),
});

// A learner's report of a mistake (ADR 0027). Invalid rows reject the snapshot, as a malformed
// attempt or LiD answer does: the app never writes one, so one in a file is a defect to see.
const reportSchema = z.object({
  id: z.string().min(1),
  ts: z.number(),
  ref: z.object({
    kind: z.enum(REPORT_KINDS),
    id: z.string().min(1),
    revision: z.number().int().min(1).optional(),
  }),
  text: z
    .string()
    .max(REPORT_TEXT_MAX)
    .refine((text) => text.trim().length > 0, 'a report needs text'),
  given: z.string().optional(),
  lang: z.string().optional(),
  path: z.string().optional(),
});

// A report's category, quote of page text and section heading (ADR 0027), written from v12 on. A
// v9–v11 file parses its reports without them, so none can be smuggled past its version.
const reportSchemaV12 = reportSchema.extend({
  category: z.enum(REPORT_CATEGORIES).optional(),
  quote: z.string().min(1).max(REPORT_QUOTE_MAX).optional(),
  section: z.string().min(1).optional(),
});

/** A fresh empty state per snapshot, never a shared object a caller could mutate. */
const emptyLid = (): LidState => ({ cards: {}, answers: [], exams: [] });

const snapshotBody = z.object({
  exportedAt: z.string(),
  profile: z.string().optional(),
  attempts: z.array(attemptSchema),
  cards: z.record(z.string(), cardSchema),
  sessions: z.array(sessionSchema).default([]),
  topics: z.record(z.string(), topicSchema).default({}),
  goal: goalSchema.optional(),
  feedback: z.record(z.string(), feedbackSchema).default({}),
});

const snapshotSchemas = {
  1: snapshotBody.extend({ version: z.literal(1) }),
  2: snapshotBody.extend({ version: z.literal(2) }),
  3: snapshotBody.extend({ version: z.literal(3) }),
  4: snapshotBody.extend({ version: z.literal(4) }),
  5: snapshotBody.extend({ version: z.literal(5) }),
  6: snapshotBody.extend({ version: z.literal(6) }),
  7: snapshotBody.extend({ version: z.literal(7) }),
  8: snapshotBody.extend({ version: z.literal(8), lid: lidStateSchema.default(emptyLid) }),
  9: snapshotBody.extend({
    version: z.literal(9),
    lid: lidStateSchema.default(emptyLid),
    reports: z.array(reportSchema).default([]),
  }),
  // Finished runs on the Prüfung pages (ADR 0028). An invalid run rejects the snapshot, as an
  // invalid report does: the app never writes one.
  10: snapshotBody.extend({
    version: z.literal(10),
    lid: lidStateSchema.default(emptyLid),
    reports: z.array(reportSchema).default([]),
    examRuns: z.array(examRunSchema).default([]),
  }),
  // The day each Entdecken piece was first read (ADR 0031): piece id → local `YYYY-MM-DD`.
  11: snapshotBody.extend({
    version: z.literal(11),
    lid: lidStateSchema.default(emptyLid),
    reports: z.array(reportSchema).default([]),
    examRuns: z.array(examRunSchema).default([]),
    discoveryRead: z.record(z.string().min(1), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).default({}),
  }),
  // A report may carry a category, a quote of page text and its section heading: a v11 client
  // would strip them from every report it merges and pushes, so it refuses a v12 file instead.
  12: snapshotBody.extend({
    version: z.literal(12),
    lid: lidStateSchema.default(emptyLid),
    reports: z.array(reportSchemaV12).default([]),
    examRuns: z.array(examRunSchema).default([]),
    discoveryRead: z.record(z.string().min(1), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).default({}),
  }),
} as const;

/**
 * Every version `parseProgressSnapshot` accepts, ascending. Consumers that pre-screen a
 * snapshot's `version` (the progress audit) must read this list rather than copy it: the
 * audit carried a hand-written `[1..5]` and rejected live v6 exports the day v6 shipped.
 */
export const SUPPORTED_SNAPSHOT_VERSIONS = Object.keys(snapshotSchemas)
  .map(Number)
  .sort((a, b) => a - b);

type NormalizedSnapshot = z.infer<(typeof snapshotSchemas)[keyof typeof snapshotSchemas]>;

/**
 * The one normalization every version passes through. `lid`, `reports`, `examRuns` and
 * `discoveryRead` are explicit rather than spread through: older versions predate them, and zod
 * strips unknown keys from their bodies, so the only LiD state, report, exam run or read record a
 * migrated snapshot can carry is one its own schema parsed.
 */
function asV12(
  snapshot: NormalizedSnapshot,
  lid: LidState,
  reports: LearnerReport[],
  examRuns: ExamRun[],
  discoveryRead: DiscoveryRead,
): ProgressSnapshot {
  // The same map the live store applies on open — one implementation, two entry points.
  const cards = migrateCardIds(snapshot.cards, mergeCards);
  const attempts = migrateAttemptSetIds(snapshot.attempts);
  return {
    ...snapshot,
    attempts,
    cards,
    lid,
    reports,
    examRuns,
    discoveryRead,
    version: 12,
  } as ProgressSnapshot;
}

/** Explicit compatibility steps. Keep these visible even while a step only adds defaults. */
export const migrateSnapshotV1 = (snapshot: z.infer<(typeof snapshotSchemas)[1]>) =>
  asV12(snapshot, emptyLid(), [], [], {});
export const migrateSnapshotV2 = (snapshot: z.infer<(typeof snapshotSchemas)[2]>) =>
  asV12(snapshot, emptyLid(), [], [], {});
export const migrateSnapshotV3 = (snapshot: z.infer<(typeof snapshotSchemas)[3]>) =>
  asV12(snapshot, emptyLid(), [], [], {});
export const migrateSnapshotV4 = (snapshot: z.infer<(typeof snapshotSchemas)[4]>) =>
  asV12(snapshot, emptyLid(), [], [], {});
export const migrateSnapshotV5 = (snapshot: z.infer<(typeof snapshotSchemas)[5]>) =>
  asV12(snapshot, emptyLid(), [], [], {});
export const migrateSnapshotV6 = (snapshot: z.infer<(typeof snapshotSchemas)[6]>) =>
  asV12(snapshot, emptyLid(), [], [], {});
export const migrateSnapshotV7 = (snapshot: z.infer<(typeof snapshotSchemas)[7]>) =>
  asV12(snapshot, emptyLid(), [], [], {});
export const migrateSnapshotV8 = (snapshot: z.infer<(typeof snapshotSchemas)[8]>) =>
  asV12(snapshot, snapshot.lid, [], [], {});
export const migrateSnapshotV9 = (snapshot: z.infer<(typeof snapshotSchemas)[9]>) =>
  asV12(snapshot, snapshot.lid, snapshot.reports, [], {});
// `answers` and `texts` arrive keyed by strings, as JSON keeps every key; `ExamRunRecord` reads
// them by item and Teil number, which JavaScript looks up as those same strings.
export const migrateSnapshotV10 = (snapshot: z.infer<(typeof snapshotSchemas)[10]>) =>
  asV12(snapshot, snapshot.lid, snapshot.reports, snapshot.examRuns as ExamRun[], {});
export const migrateSnapshotV11 = (snapshot: z.infer<(typeof snapshotSchemas)[11]>) =>
  asV12(
    snapshot,
    snapshot.lid,
    snapshot.reports,
    snapshot.examRuns as ExamRun[],
    snapshot.discoveryRead,
  );
export const migrateSnapshotV12 = (snapshot: z.infer<(typeof snapshotSchemas)[12]>) =>
  asV12(
    snapshot,
    snapshot.lid,
    snapshot.reports,
    snapshot.examRuns as ExamRun[],
    snapshot.discoveryRead,
  );

/** Parse and normalize every supported snapshot version at the import boundary. */
export function parseProgressSnapshot(input: unknown): ProgressSnapshot {
  if (!input || typeof input !== 'object' || !('version' in input)) {
    throw new Error('Progress snapshot has no version.');
  }
  switch ((input as { version?: unknown }).version) {
    case 1:
      return migrateSnapshotV1(snapshotSchemas[1].parse(input));
    case 2:
      return migrateSnapshotV2(snapshotSchemas[2].parse(input));
    case 3:
      return migrateSnapshotV3(snapshotSchemas[3].parse(input));
    case 4:
      return migrateSnapshotV4(snapshotSchemas[4].parse(input));
    case 5:
      return migrateSnapshotV5(snapshotSchemas[5].parse(input));
    case 6:
      return migrateSnapshotV6(snapshotSchemas[6].parse(input));
    case 7:
      return migrateSnapshotV7(snapshotSchemas[7].parse(input));
    case 8:
      return migrateSnapshotV8(snapshotSchemas[8].parse(input));
    case 9:
      return migrateSnapshotV9(snapshotSchemas[9].parse(input));
    case 10:
      return migrateSnapshotV10(snapshotSchemas[10].parse(input));
    case 11:
      return migrateSnapshotV11(snapshotSchemas[11].parse(input));
    case 12:
      return migrateSnapshotV12(snapshotSchemas[12].parse(input));
    default:
      throw new Error(
        `Unsupported progress snapshot version: ${String((input as { version?: unknown }).version)}`,
      );
  }
}

export function isProgressSnapshot(input: unknown): input is ProgressSnapshot {
  try {
    parseProgressSnapshot(input);
    return true;
  } catch {
    return false;
  }
}
