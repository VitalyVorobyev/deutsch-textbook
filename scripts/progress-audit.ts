/**
 * Compact progress audit for agents and course authors.
 *
 * The raw snapshot remains the source of truth. This command joins attempts to
 * authored exercises, re-grades rejected translations with today's contracts,
 * and prints only the evidence needed for a grading/content review.
 *
 * Usage:
 *   bun run progress:audit --profile vitaly
 *   bun run progress:audit --profile vitaly --pull        # fetch the cloud snapshot first
 *   bun run progress:audit --profile vitaly --json
 *   bun run progress:audit --snapshot progress/vitaly/2026-07-13.json
 *   bun run progress:audit --profile vitaly --item a2/perfekt-haben-sein:uebersetzen-pizza
 *   bun run progress:audit --profile vitaly --project 2026-08-02
 *   bun run progress:audit --profile vitaly --lapses
 *   bun run progress:audit --profile vitaly --rejections --since 2026-07-01
 *
 * A snapshot holding Leben-in-Deutschland answers (v8, ADR 0009) gets one more section at the
 * end. That trainer keeps its own store key, so nothing above it counts a LiD answer.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import YAML from 'yaml';
import {
  answerMatches,
  clozeGapHeads,
  clozeGaps,
  dictationMatches,
  fillCloze,
  normalizeTranslation,
  parseCloze,
} from '@da/grading/cloze';
import { evaluateFocusEvidence } from '@da/grading/evidence';
import {
  closestTranslationCandidate,
  gradeTranslation,
  spelledLikeItem,
  type TranslationSpec,
} from '@da/grading/production';
import { attemptScore, isVerifiedEvidence } from '../src/lib/scoring';
import { isPretestAttempt, isRetiredRevision, type RevisionLookup } from '../src/lib/weakness';
import { decisionKey, loadGradingDecisions } from '@da/content/grading-decisions';
import { loadLidBank, loadLidNotes, loadLidTopics, lidTopicModules } from '@da/content/lid';
import { MUSTER_KINDS, type GradingDecision } from '@da/schema';
import { LID_EXAM, type LidBank, type LidTopics } from '@da/schema/lid';
import { lidReadiness, lidStatuses, type LidState } from '../src/lib/lid';
import { SUPPORTED_SNAPSHOT_VERSIONS } from '../src/lib/snapshot-schema';
import { currentItemSetId, migrateAttemptSetIds } from '../src/lib/set-id-migration';
import {
  armedAt,
  dueProbes,
  probeAttempts,
  probeFamilies,
  PROBE_INTERVALS_DAYS,
} from '../src/lib/probes';
import type { Attempt } from '../src/lib/store';
import { cardIdFamily } from '../src/lib/srs';
import { acceptedCellAnswers, type TableCellLike } from '../src/lib/table';

const DAY = 86_400_000;
const RECENT_DAYS = 30;
const DEFAULT_LIMIT = 10;

export interface AuditAttempt {
  setId: string;
  itemId: string;
  itemType: string;
  itemRevision?: number;
  correct: boolean;
  correctParts?: number;
  totalParts?: number;
  given: string;
  focus?: string;
  focusEvidence?: 'retained' | 'failed' | 'unknown';
  evidence?: 'verified' | 'practice';
  responseMode?: string;
  outcomes?: string[];
  practice?: {
    kind: 'writing' | 'speaking';
    draft?: string;
    revision?: string;
    /** Legacy only: written by the retired staged self-assessment. */
    before?: Array<'met' | 'needs-work'>;
    after?: Array<'met' | 'needs-work'>;
  };
  ts: number;
}

interface AuditCard {
  reps?: number;
  lapses?: number;
  stability?: number;
  last_review?: string;
}

/**
 * A lexeme with this many lapses **in the production direction** is what the operating
 * program calls a review trigger for that *entry* — its forms, its contrast and its
 * context — not a signal about the learner: "Two productive-direction lapses on one lexeme
 * trigger review of its forms, contrast and context" (docs/authoring/authoring-checklists.md, "Decision rules").
 *
 * The direction is part of the rule, not a detail of it, so `needingReview` filters to
 * `x-de` — a recognition card that lapses is telling you the learner cannot read the word
 * yet, which is a different problem from a gloss that cannot be answered, and putting it in
 * the same work-list sends an author to rewrite a sound entry. The aggregate `byDirection`
 * table keeps both directions, because *how far apart* they run is the monitoring signal
 * that found this in the first place.
 *
 * The `--lapses` view exists because the deck table cannot answer the question the rule
 * asks. `wohnen-umzug | 14 cards | 10 lapses` is unreadable: it is either ten mildly
 * awkward cards or one broken one. One pass found the latter — 22 cards over
 * the threshold, 21 of them the production direction, and the worst sitting at 0.0–0.4
 * days of stability after 14–25 repetitions. `stability` is reported beside the lapse count
 * rather than instead of it because the pair narrows the question — a card that will not
 * consolidate across twenty repetitions is worth opening — but it does not answer it. That
 * same pass confirmed a gloss collision for five of the nine worst cards and *disconfirmed*
 * it for four, which had no rival entry anywhere in the corpus and were left untouched. The
 * columns are a trigger to inspect, never a diagnosis.
 */
const LAPSE_REVIEW_THRESHOLD = 2;

/** The direction the lapse-review rule is about: the learner produces German. */
const PRODUCTION_DIRECTION = 'x-de';

export interface AuditSnapshot {
  version: number;
  exportedAt: string;
  profile?: string;
  attempts: AuditAttempt[];
  cards: Record<string, AuditCard>;
  sessions?: Array<{ date: string; reviewed: number | null; trained: number; ts: number }>;
  topics?: Record<string, unknown>;
  feedback?: Record<
    string,
    { artifactId: string; difficulty?: string; useful?: boolean; wantsMore?: boolean; ts: number }
  >;
  /** Leben in Deutschland (v8+); absent from older snapshots */
  lid?: LidState;
}

export interface ExerciseItem {
  id: string;
  revision?: number;
  type: string;
  prompt?: string;
  prompt_en?: string;
  prompt_ru?: string;
  prompt_uk?: string;
  answer?: string;
  accept?: string[];
  /** a cloze item's gapped text, or the sentence a `listen` item speaks */
  text?: string;
  instruction?: AuthoredHalves;
  /** shown under a cloze while it is answered; under a dictation only once it is checked */
  translation?: AuthoredHalves;
  /** a table's own heading, column headers and rows */
  title?: string;
  columns?: string[];
  rows?: Array<{ label: string; cells: TableCellLike[] }>;
  focus?: string;
  key_tokens?: string[];
  /** As written in the YAML: an omitted list is absent here, not the schema's `[]`. */
  focus_evidence?: { retained?: string[]; failed?: string[]; case_sensitive?: boolean };
  outcomes?: string[];
}

export interface CatalogItem extends ExerciseItem {
  setId: string;
  topic?: string;
  role?: string;
  arming?: string[];
  /** a retired set's item: it still resolves its old attempts, but no probe family is built on it */
  retired?: boolean;
}

/** The prompt as each explanation language shows it; absent halves fall back to EN at render. */
export interface PromptHalves {
  en?: string;
  ru?: string;
  uk?: string;
}

/** An instruction or translation, which may also have a German-medium half. */
export interface AuthoredHalves extends PromptHalves {
  de?: string;
}

/**
 * Every prompt the item ships — never just the English one.
 *
 * `prompt_en` and `prompt_ru` are the same sentence written independently, and they do not
 * carry the same information: a bare Russian noun marks no definiteness, so `Завтра я куплю
 * лампу` leaves both `eine Lampe` and `die Lampe` open where *Tomorrow I am buying a lamp*
 * does not. An audit that printed only the English half sent a whole line of determiner
 * rulings against text the learner never saw — `a1/akkusativ:uebersetzen-lampe` was ruled
 * `confirm` and reversed for exactly that reason. The ruling
 * author has to be shown the prompt the learner answered.
 */
export function promptHalves(item: ExerciseItem): PromptHalves {
  return { en: item.prompt_en ?? item.prompt, ru: item.prompt_ru, uk: item.prompt_uk };
}

export interface PerformanceRow {
  name: string;
  attempts: number;
  verified: number;
  score: number;
  possible: number;
}

export interface FocusSignal {
  focus: string;
  status: 'persistent' | 'historical';
  attempts: number;
  wrong: number;
  recentWrong: number;
  distinctWrongItems: number;
  probeWrong: number;
  recovered: boolean;
  lastWrongAt: string;
}

export interface RejectedRendering {
  given: string;
  count: number;
  latestAt: string;
  reasons: string[];
}

export interface GradingCandidate {
  ref: string;
  /** every prompt the item ships, so a ruling cannot be made against the wrong one */
  prompts: PromptHalves;
  answer: string;
  accept: string[];
  keyTokens: string[];
  focus?: string;
  rejected: RejectedRendering[];
}

/** The item types whose answer is typed German and logged whole in `given`. */
export const REJECTION_TYPES = ['translate', 'cloze', 'table', 'listen'] as const;
export type RejectionType = (typeof REJECTION_TYPES)[number];

/** One gap or cell of a multi-part answer that today's grader rejects. */
export interface FailedPart {
  part: string;
  given: string;
  /** the authored forms of that part */
  expected: string[];
}

/** One distinct answer (`normalizeTranslation`) the learner typed and the grader rejected. */
export interface UnreviewedRejection {
  given: string;
  count: number;
  latestAt: string;
  /**
   * Older item revisions among the attempts, ascending. When `regraded` is false every attempt
   * answered one of them, so nothing here says what today's item would make of the answer.
   */
  oldRevisions: number[];
  regraded: boolean;
  /** which parts failed; absent for a one-part item and for an answer that is not regraded */
  failedParts?: FailedPart[];
  /** the parts logged with the latest attempt, where it carries them */
  loggedParts?: { correct: number; total: number };
}

export interface UnreviewedItem {
  ref: string;
  item: CatalogItem;
  rejected: UnreviewedRejection[];
}

/**
 * Rejected typed answers with no ruling that the grading-review queue never shows. Report only:
 * nothing else in the audit reads it.
 */
export interface UnreviewedRejections {
  /** lower bound on the attempts counted, ISO date */
  since?: string;
  byType: Array<{ type: RejectionType; distinct: number; attempts: number }>;
  /** distinct answers left out because today's grader accepts them, whatever the queue holds */
  acceptedToday: number;
  /** attempts left out because no item of that type has their id any more */
  unresolved: number;
  /** present only when asked for (`--rejections`): the list is far longer than the rest */
  items?: UnreviewedItem[];
}

export interface ItemDetail {
  ref: string;
  item?: CatalogItem;
  attempts: AuditAttempt[];
}

export interface ProgressAudit {
  snapshot: {
    path: string;
    version: number;
    profile?: string;
    exportedAt: string;
    ageDays: number;
    stale: boolean;
  };
  counts: {
    attempts: number;
    cards: number;
    sessions: number;
    topics: number;
    readings: number;
    gradingReviewExcluded: number;
    revisionKnown: number;
    revisionMismatch: number;
    writingRevisions: number;
    writingChanged: number;
  };
  byItemType: PerformanceRow[];
  byResponseMode: PerformanceRow[];
  byTopic: PerformanceRow[];
  byCycle: PerformanceRow[];
  cards: {
    graded: number;
    lapses: number;
    withLapses: number;
    byDirection: Array<{ direction: string; cards: number; lapses: number }>;
    byDeck: Array<{ deck: string; cards: number; lapses: number }>;
    needingReview: Array<{
      deck: string;
      headword: string;
      direction: string;
      lapses: number;
      reps: number;
      stability?: number;
    }>;
  };
  /**
   * Formen cards (the pattern family, ADR 0029), reported apart: `cards` above is the
   * vocabulary family alone, so its totals, deck table and lapse work-list mean what they
   * always meant.
   */
  formen: FormenSummary;
  /** Muster cards (the pattern family's authored kinds), one row per kind, apart from Formen. */
  muster: MusterSummary;
  delayed: {
    attempts: number;
    correct: number;
    probes: {
      attempts: number;
      loggedCorrect: number;
      currentCorrect: number;
      focusRetained: number;
      focusFailed: number;
      focusUnknown?: number;
      /**
       * The same three verdicts split by the competence each probe was aimed at, which is the
       * grouping the retention gate is stated in. The pooled counters above cannot answer it: they
       * mix both levels, and the gate is per level.
       */
      byCompetence: CompetenceRetention[];
      /**
       * Whether each competence *can* be readable by the projection date — the question
       * that decides whether the gate can be read at all, and one the retention table
       * cannot answer because it is keyed off attempts that have already happened.
       */
      byReadability: CompetenceReadability[];
      /** the projection horizon, ISO date */
      projectTo: string;
      dueNow: number;
      overdue: number;
      maxOverdueDays: number;
      maxTakenInOneDay: number;
      /**
       * Distribution of the intervals that actually elapsed for taken probes (days from
       * arming to the probe attempt), vs the nominal 2/7/21. An overdue probe is valid
       * data — the elapsed interval is the one reported — but the drift between the two
       * is what any decision about the schedule has to read.
       */
      actualIntervals: Array<{ days: number; count: number }>;
    };
  };
  sessionWorkload: { sessions: number; averageReviewed: number; averageTrained: number };
  gradingCandidates: GradingCandidate[];
  gradingDecisions: {
    /** decisions that matched a logged rejected rendering of their item */
    ruled: number;
    /** queueable renderings still awaiting a linguistic ruling */
    undecided: number;
    /** decisions matching no logged rendering (content or normalization moved on) */
    orphaned: number;
  };
  unreviewedRejections: UnreviewedRejections;
  focusSignals: FocusSignal[];
  feedback: AuditSnapshot['feedback'];
  /** present only when the snapshot holds LiD answers */
  lid?: LidAudit;
  detail?: ItemDetail;
}

/** The Leben-in-Deutschland trainer, reported as facts (ADR 0009): no pass probability. */
export interface LidAudit {
  answers: number;
  /** questions in the bank */
  total: number;
  seen: number;
  /** each question's status (`lidQuestionStatus`: one verdict per day, a retry cannot rescue it) */
  secure: number;
  shaky: number;
  missed: number;
  /** question states due at the snapshot's export time */
  due: number;
  /** the statuses by module and then by topic, in topics.yaml order */
  byGroup: Array<{
    module: string;
    /** absent on a module's own total row */
    topic?: string;
    questions: number;
    seen: number;
    secure: number;
    shaky: number;
    missed: number;
  }>;
  /** answered wrong most often, every mode counted */
  mostMissed: Array<{ id: string; wrong: number; answers: number; question: string }>;
  /** mocks, most recent first */
  exams: Array<{
    date: string;
    correct: number;
    items: number;
    passEinbuergerung: boolean;
    passOrientierungskurs: boolean;
    timedOut: boolean;
  }>;
  examsTotal: number;
}

/** What the LiD section joins answers to: the bank, its topics and the notes that place them. */
export interface LidAuditContext {
  bank: Pick<LidBank, 'questions'>;
  topics: LidTopics;
  /** question id → topic id */
  placement: Map<string, string>;
}

export interface AuditOptions {
  snapshotPath: string;
  catalog: Map<string, CatalogItem>;
  /** committed linguistic rulings (data/grading-decisions.yaml) */
  decisions?: GradingDecision[];
  /** the LiD bank and topics — needed only when the snapshot holds LiD answers */
  lid?: LidAuditContext;
  now?: number;
  limit?: number;
  itemRef?: string;
  /** Muster deck id → its kind (`loadMusterKinds`), so a stored card id names its kind. */
  musterKinds?: Record<string, string>;
  /**
   * Horizon for the readability projection, as an epoch ms. Defaults to the snapshot's
   * export date plus the longest scheduled interval — the point by which a family armed on
   * export day would have completed its schedule. Pass the retention-gate date to ask the
   * question that actually matters: can the gate be read when it is due?
   */
  projectTo?: number;
  /**
   * List the answers of `unreviewedRejections`, not only their counts. `since` (epoch ms) leaves
   * earlier attempts out of that report, and of nothing else.
   */
  rejections?: { since?: number };
}

const itemRef = (setId: string, itemId: string) => `${setId}:${itemId}`;
const iso = (ts: number) => new Date(ts).toISOString();
const compareAttempts = (a: AuditAttempt, b: AuditAttempt) =>
  a.ts - b.ts ||
  a.setId.localeCompare(b.setId) ||
  a.itemId.localeCompare(b.itemId) ||
  a.given.localeCompare(b.given);
const pct = (score: number, possible: number) =>
  possible === 0 ? '—' : `${Math.round((score / possible) * 100)}%`;
const bare = (word: string) => word.replace(/[.,!?;:]+$/, '');
const tokens = (text: string) => normalizeTranslation(text).split(/\s+/).filter(Boolean).map(bare);

function parseItemRef(ref: string): { setId: string; itemId: string } {
  const at = ref.lastIndexOf(':');
  if (at <= 0 || at === ref.length - 1)
    throw new Error(`Invalid --item "${ref}"; expected <set-id>:<item-id>`);
  // A ref written before a rename or a move names the item where it lives now, like the attempts.
  const itemId = ref.slice(at + 1);
  return { setId: currentItemSetId(ref.slice(0, at), itemId), itemId };
}

export function resolveSnapshotPath(root: string, profile?: string, explicit?: string): string {
  if (explicit) return isAbsolute(explicit) ? explicit : resolve(root, explicit);
  if (!profile) throw new Error('Pass --profile <slug> or --snapshot <path>.');
  const dir = join(root, 'progress', profile);
  let files: string[];
  try {
    files = readdirSync(dir)
      .filter((file) => file.endsWith('.json'))
      .sort();
  } catch {
    throw new Error(`Progress profile not found: ${profile}`);
  }
  const newest = files.at(-1);
  if (!newest) throw new Error(`No JSON snapshots found in progress/${profile}.`);
  return join(dir, newest);
}

export function readSnapshot(path: string): AuditSnapshot {
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<AuditSnapshot>;
  if (
    !SUPPORTED_SNAPSHOT_VERSIONS.includes(parsed.version ?? 0) ||
    !Array.isArray(parsed.attempts) ||
    !parsed.cards ||
    typeof parsed.cards !== 'object'
  ) {
    const min = SUPPORTED_SNAPSHOT_VERSIONS[0];
    const max = SUPPORTED_SNAPSHOT_VERSIONS.at(-1);
    throw new Error(`Not a valid Deutsch-Atlas v${min}-v${max} progress snapshot: ${path}`);
  }
  return {
    version: parsed.version!,
    exportedAt: parsed.exportedAt ?? '',
    profile: parsed.profile,
    // Snapshot files are read here directly, not through the app's import path, so the set
    // rename and item move maps are applied here too.
    attempts: migrateAttemptSetIds(parsed.attempts),
    cards: parsed.cards,
    sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    topics: parsed.topics && typeof parsed.topics === 'object' ? parsed.topics : {},
    feedback: parsed.feedback && typeof parsed.feedback === 'object' ? parsed.feedback : {},
    ...(hasLidAnswers(parsed) ? { lid: parsed.lid } : {}),
  };
}

function hasLidAnswers(
  snapshot: Partial<AuditSnapshot>,
): snapshot is Partial<AuditSnapshot> & { lid: LidState } {
  const lid = snapshot.lid;
  return (
    !!lid &&
    typeof lid === 'object' &&
    Array.isArray(lid.answers) &&
    lid.answers.length > 0 &&
    !!lid.cards &&
    typeof lid.cards === 'object' &&
    Array.isArray(lid.exams)
  );
}

/**
 * The LiD section. Accuracy is the MOST RECENT answer per question, not every answer pooled: a
 * question missed three times last week and right twice since is a question the learner now
 * knows, and pooling would keep reporting it as weak. The most-missed list is the opposite
 * question — which items keep costing answers — so it counts every wrong answer.
 */
function lidSummary(
  lid: LidState,
  context: LidAuditContext,
  exportedAt: number,
  limit: number,
): LidAudit {
  const ids = context.bank.questions.map((q) => q.id);
  const text = new Map(context.bank.questions.map((q) => [q.id, q.question]));
  const readiness = lidReadiness(lid, ids, new Date(exportedAt));

  const status = lidStatuses(lid, ids);
  const tally = new Map<string, { wrong: number; answers: number; lastWrong: number }>();
  for (const answer of lid.answers) {
    const row = tally.get(answer.q) ?? { wrong: 0, answers: 0, lastWrong: 0 };
    row.answers += 1;
    if (!answer.correct) {
      row.wrong += 1;
      row.lastWrong = Math.max(row.lastWrong, answer.ts);
    }
    tally.set(answer.q, row);
  }

  const topicOf = lidTopicModules(context.topics);
  const byGroup: LidAudit['byGroup'] = [];
  for (const module of context.topics.modules) {
    const empty = { questions: 0, seen: 0, secure: 0, shaky: 0, missed: 0 };
    const total = { module: module.title_de, ...empty };
    const rows = module.topics.map((topic) => ({
      module: module.title_de,
      topic: topic.title_de,
      ...empty,
    }));
    for (const id of ids) {
      const topic = context.placement.get(id);
      const place = topic ? topicOf.get(topic) : undefined;
      if (!place || place.module !== module.id) continue;
      const row = rows[module.topics.findIndex((t) => t.id === topic)]!;
      const own = status.get(id)!;
      for (const r of [total, row]) {
        r.questions += 1;
        if (own !== 'unseen') {
          r.seen += 1;
          r[own] += 1;
        }
      }
    }
    byGroup.push(total, ...rows.filter((row) => row.seen > 0));
  }

  const exams = [...lid.exams].sort((a, b) => b.submittedAt - a.submittedAt);
  return {
    answers: lid.answers.length,
    total: readiness.total,
    seen: readiness.seen,
    secure: readiness.secure,
    shaky: readiness.shaky,
    missed: readiness.missed,
    due: readiness.due,
    byGroup,
    mostMissed: [...tally.entries()]
      .filter(([, row]) => row.wrong > 0)
      .sort(
        ([a, x], [b, y]) => y.wrong - x.wrong || y.lastWrong - x.lastWrong || a.localeCompare(b),
      )
      .slice(0, limit)
      .map(([id, row]) => ({
        id,
        wrong: row.wrong,
        answers: row.answers,
        question: text.get(id) ?? '(not in the bank)',
      })),
    exams: exams.slice(0, limit).map((run) => ({
      date: iso(run.submittedAt).slice(0, 10),
      correct: run.correct,
      items: run.items.length,
      passEinbuergerung: run.correct >= LID_EXAM.passEinbuergerung,
      passOrientierungskurs: run.correct >= LID_EXAM.passOrientierungskurs,
      timedOut: run.timedOut,
    })),
    examsTotal: exams.length,
  };
}

/** Load what the LiD section joins to — only called when a snapshot holds LiD answers. */
export function loadLidAuditContext(root: string): LidAuditContext {
  return {
    bank: loadLidBank(root),
    topics: loadLidTopics(root),
    placement: new Map(loadLidNotes(root).map((note) => [note.id, note.topic])),
  };
}

/**
 * True only when the attempt names a revision and it is *not* the one the item ships today —
 * i.e. the task contract demonstrably changed under the learner, so today's answer key would
 * grade an answer to a question they were never asked.
 *
 * An **absent** revision is not a mismatch. No attempt logged before the v5 contract carries one,
 * which is still 853 of the 2215 attempts in the current snapshot — 1362 carry one, of which 68
 * mismatch (`counts.revisionKnown` / `counts.revisionMismatch`, `bun run
 * progress:audit --profile vitaly`). Treating "unknown" as "changed" would retire the rest from
 * this audit: the grading-review queue would be permanently empty and, worse, its `excluded` set
 * would be too — re-admitting rejections that today's grader accepts back into the focus signal,
 * which is exactly the false attribution the review exists to prevent.
 * Replaying here is read-only analysis; it never rewrites a learner's logged result.
 *
 * `isRetiredRevision` (`src/lib/weakness.ts`) is the same rule applied to the weakness signal,
 * where the consequence is not "do not regrade" but "this is not evidence about the tag".
 */
function revisionKnownMismatch(attempt: AuditAttempt, item: CatalogItem): boolean {
  return attempt.itemRevision !== undefined && attempt.itemRevision !== (item.revision ?? 1);
}

export function loadExerciseCatalog(root: string): Map<string, CatalogItem> {
  const exerciseRoot = join(root, 'content', 'exercises');
  const files = readdirSync(exerciseRoot, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.yaml'))
    .sort();
  const catalog = new Map<string, CatalogItem>();
  for (const file of files) {
    const setId = relative(exerciseRoot, join(exerciseRoot, file))
      .split(sep)
      .join('/')
      .replace(/\.yaml$/, '');
    const data = YAML.parse(readFileSync(join(exerciseRoot, file), 'utf8')) as {
      topic?: string;
      role?: string;
      arming?: string[];
      retired?: boolean;
      items?: ExerciseItem[];
    };
    for (const item of data.items ?? [])
      catalog.set(itemRef(setId, item.id), {
        ...item,
        setId,
        topic: data.topic,
        role: data.role,
        arming: data.arming,
        ...(data.retired ? { retired: true } : {}),
      });
  }

  const readingRoot = join(root, 'content', 'reading');
  const readings = readdirSync(readingRoot, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.yaml'))
    .sort();
  for (const file of readings) {
    const pathId = relative(readingRoot, join(readingRoot, file))
      .split(sep)
      .join('/')
      .replace(/\.yaml$/, '');
    const setId = `reading:${pathId}`;
    const data = YAML.parse(readFileSync(join(readingRoot, file), 'utf8')) as {
      topic?: string;
      questions?: ExerciseItem[];
    };
    for (const question of data.questions ?? [])
      catalog.set(itemRef(setId, question.id), { ...question, setId, topic: data.topic });
  }
  return catalog;
}

function performance(
  attempts: AuditAttempt[],
  key: (attempt: AuditAttempt) => string,
): PerformanceRow[] {
  const rows = new Map<string, PerformanceRow>();
  for (const attempt of attempts) {
    const name = key(attempt);
    const row = rows.get(name) ?? { name, attempts: 0, verified: 0, score: 0, possible: 0 };
    row.attempts += 1;
    if (isVerifiedEvidence(attempt)) {
      row.verified += 1;
      row.possible += 1;
      row.score += attemptScore(attempt);
    }
    rows.set(name, row);
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function currentSpec(item: CatalogItem): TranslationSpec {
  return {
    answer: item.answer!,
    accept: item.accept,
    focus: item.focus,
    keyTokens: item.key_tokens,
  };
}

/** Exact, positional preservation against the closest authored rendering. */
function keyTokensIntact(given: string, item: CatalogItem): boolean {
  if (!item.key_tokens?.length || !item.answer) return false;
  const target = tokens(closestTranslationCandidate(given, currentSpec(item)));
  const got = tokens(spelledLikeItem(given, currentSpec(item)));
  const keys = new Set(item.key_tokens.map(bare));
  const answerHead = bare(tokens(item.answer)[0] ?? '');
  if (keys.has(answerHead)) {
    keys.add(answerHead.charAt(0).toLowerCase() + answerHead.slice(1));
  }
  return (
    target.length === got.length &&
    target.every((token, index) => {
      if (!keys.has(token) && !(index === 0 && keys.has(token.toLowerCase()))) return true;
      return (
        token === got[index] || (index === 0 && token.toLowerCase() === got[index]?.toLowerCase())
      );
    })
  );
}

function attemptKey(attempt: AuditAttempt): string {
  return `${attempt.setId}|${attempt.itemId}|${attempt.ts}`;
}

function gradingReview(
  attempts: AuditAttempt[],
  catalog: Map<string, CatalogItem>,
  decisions: GradingDecision[],
): {
  candidates: GradingCandidate[];
  excluded: Set<string>;
  /**
   * Confirmed attempts re-enter the focus signals with attribution recomputed under
   * today's grading contract — never with the stored historical `focus` tag. Many
   * renderings are queued precisely because today's grader leaves the divergence
   * outside the targeted focus; a tag stored by an older grader would inject exactly
   * the false entry the weakness signal must not contain.
   */
  refocused: Map<string, string | undefined>;
  ruled: number;
  undecided: number;
  orphaned: number;
} {
  const decisionFor = new Map<string, GradingDecision>();
  for (const decision of decisions)
    decisionFor.set(decisionKey(decision.item, decision.given), decision);

  const groups = new Map<string, AuditAttempt[]>();
  const excluded = new Set<string>();
  // Every logged rejected-translate rendering, stale revisions included — a decision on
  // a rendering whose item contract has since changed is applied history, not an orphan.
  const matchable = new Set<string>();
  for (const attempt of attempts) {
    if (attempt.itemType !== 'translate' || attempt.correct) continue;
    const ref = itemRef(attempt.setId, attempt.itemId);
    const item = catalog.get(ref);
    if (!item?.answer || item.type !== 'translate') continue;
    matchable.add(decisionKey(ref, attempt.given));
    // A *changed* task contract retains its logged result: replaying it against today's
    // answer key would grade an answer to a question the learner was never asked. An
    // unknown revision is legacy, not changed, and stays in the review.
    if (revisionKnownMismatch(attempt, item)) {
      // An accept/constrain ruling judges the rendering against the contract the learner
      // actually faced, so its exclusion survives the paired revision bump — otherwise the
      // content edit the ruling requires would put the attempt's stored focus right back
      // into the signals the ruling withheld it from. confirm keeps the as-logged record:
      // its attribution was real under the answered contract, and recomputing it against
      // the changed item would replay.
      const decision = decisionFor.get(decisionKey(ref, attempt.given));
      if (decision && decision.decision !== 'confirm') excluded.add(attemptKey(attempt));
      continue;
    }
    groups.set(ref, [...(groups.get(ref) ?? []), attempt]);
  }

  const candidates: GradingCandidate[] = [];
  const refocused = new Map<string, string | undefined>();
  let undecided = 0;
  for (const [ref, rejectedAttempts] of groups) {
    const item = catalog.get(ref)!;
    const renderings = new Map<string, RejectedRendering & { attempts: AuditAttempt[] }>();
    for (const attempt of rejectedAttempts) {
      const normalized = normalizeTranslation(attempt.given);
      const rendering = renderings.get(normalized) ?? {
        given: attempt.given,
        count: 0,
        latestAt: iso(attempt.ts),
        reasons: [],
        attempts: [],
      };
      rendering.count += 1;
      rendering.attempts.push(attempt);
      if (attempt.ts > Date.parse(rendering.latestAt)) {
        rendering.given = attempt.given;
        rendering.latestAt = iso(attempt.ts);
      }
      renderings.set(normalized, rendering);

      const verdict = gradeTranslation(attempt.given, currentSpec(item));
      if (verdict.kind !== 'wrong') {
        rendering.reasons.push('current grader no longer rejects this response');
      }
      if (verdict.kind === 'wrong' && !verdict.focus) {
        rendering.reasons.push('current grader leaves the divergence outside the targeted focus');
      }
      if (keyTokensIntact(attempt.given, item)) {
        rendering.reasons.push(
          'all graded key tokens remain intact in the closest authored rendering',
        );
      }
    }
    const queuedRenderings: (RejectedRendering & { attempts: AuditAttempt[] })[] = [];
    for (const rendering of renderings.values()) {
      if (rendering.count > 1) rendering.reasons.push('the same rejected rendering recurs');
      rendering.reasons = [...new Set(rendering.reasons)].sort();
      // Renderings without a queue reason keep today's behaviour: they feed the focus
      // signals exactly as logged and are never the decisions file's business.
      if (!rendering.reasons.length) continue;

      const decision = decisionFor.get(decisionKey(ref, rendering.given));
      if (decision?.decision === 'confirm') {
        // The rejection was right: the exclusion lifts. Attribution is recomputed
        // under today's grader (see the `refocused` contract above).
        for (const attempt of rendering.attempts) {
          const verdict = gradeTranslation(attempt.given, currentSpec(item));
          refocused.set(attemptKey(attempt), verdict.kind === 'wrong' ? verdict.focus : undefined);
        }
        continue;
      }
      // Undecided renderings stay withheld pending review; accept/constrain rulings
      // keep them withheld for good — they were never the learner's grammar errors.
      for (const attempt of rendering.attempts) excluded.add(attemptKey(attempt));
      if (decision) continue;
      undecided += 1;
      queuedRenderings.push(rendering);
    }
    if (queuedRenderings.length === 0) continue;

    candidates.push({
      ref,
      prompts: promptHalves(item),
      answer: item.answer!,
      accept: item.accept ?? [],
      keyTokens: item.key_tokens ?? [],
      focus: item.focus,
      rejected: queuedRenderings
        .map(({ attempts: _attempts, ...rendering }) => rendering)
        .sort(
          (a, b) =>
            b.count - a.count ||
            b.latestAt.localeCompare(a.latestAt) ||
            a.given.localeCompare(b.given),
        ),
    });
  }
  candidates.sort((a, b) => {
    const aCount = a.rejected.reduce((sum, row) => sum + row.count, 0);
    const bCount = b.rejected.reduce((sum, row) => sum + row.count, 0);
    const aLatest = a.rejected[0]?.latestAt ?? '';
    const bLatest = b.rejected[0]?.latestAt ?? '';
    return bCount - aCount || bLatest.localeCompare(aLatest) || a.ref.localeCompare(b.ref);
  });
  const ruled = decisions.filter((decision) =>
    matchable.has(decisionKey(decision.item, decision.given)),
  ).length;
  return { candidates, excluded, refocused, ruled, undecided, orphaned: decisions.length - ruled };
}

/**
 * A cloze or table answer's parts as today's item grades them — the calls `Cloze.tsx` and
 * `TableFill.tsx` make, on the parts they logged joined by ` / `. `undefined` when the logged
 * answer does not split into the item's parts, so it cannot be told which one failed.
 */
function gradeParts(
  item: CatalogItem,
  given: string,
): Array<FailedPart & { ok: boolean }> | undefined {
  const typed = given.split(' / ');
  const parts: Array<{ part: string; expected: string[]; ok: (answer: string) => boolean }> = [];
  if (item.type === 'cloze' && item.text) {
    const heads = clozeGapHeads(item.text);
    clozeGaps(item.text).forEach((answers, gap) =>
      parts.push({
        part: `gap ${gap + 1}`,
        expected: answers,
        ok: (answer) => answerMatches(answer, answers, { sentenceHead: heads[gap] }),
      }),
    );
  } else if (item.type === 'table') {
    for (const row of item.rows ?? [])
      row.cells.forEach((cell, c) => {
        if (cell.given) return;
        parts.push({
          part: `${row.label} · ${item.columns?.[c] ?? c + 1}`,
          expected: [cell.answer, ...(cell.accept ?? [])],
          ok: (answer) => answerMatches(answer, acceptedCellAnswers(row.cells, c, row.label)),
        });
      });
  }
  if (!parts.length || parts.length !== typed.length) return undefined;
  return parts.map(({ part, expected, ok }, index) => ({
    part,
    given: typed[index]!,
    expected,
    ok: ok(typed[index]!),
  }));
}

function acceptedToday(item: CatalogItem, given: string): boolean {
  if (item.type === 'translate')
    return !!item.answer && gradeTranslation(given, currentSpec(item)).kind !== 'wrong';
  if (item.type === 'listen')
    return !!item.text && dictationMatches(given, [item.text, ...(item.accept ?? [])]);
  return gradeParts(item, given)?.every((part) => part.ok) ?? false;
}

/**
 * The rejected answers nobody has ruled on and `gradingReview` never queues: every `cloze`,
 * `table` and `listen` miss, a first-time `translate` rendering charged to the item's own focus,
 * and any answer to an older revision. Reads the queue's result and changes nothing in it.
 */
function unreviewedRejections(
  attempts: AuditAttempt[],
  catalog: Map<string, CatalogItem>,
  decisions: GradingDecision[],
  queue: GradingCandidate[],
  list: AuditOptions['rejections'],
): UnreviewedRejections {
  const since = list?.since;
  const settled = new Set(decisions.map((decision) => decisionKey(decision.item, decision.given)));
  const queued = new Set(
    queue.flatMap(({ ref, rejected }) => rejected.map((row) => decisionKey(ref, row.given))),
  );
  const types: readonly string[] = REJECTION_TYPES;
  let unresolved = 0;
  const groups = new Map<string, { ref: string; item: CatalogItem; attempts: AuditAttempt[] }>();
  for (const attempt of attempts) {
    if (attempt.correct || !types.includes(attempt.itemType)) continue;
    if (!isVerifiedEvidence(attempt) || isPretestAttempt(attempt)) continue;
    if (since !== undefined && attempt.ts < since) continue;
    const ref = itemRef(attempt.setId, attempt.itemId);
    const item = catalog.get(ref);
    if (item?.type !== attempt.itemType) {
      unresolved += 1;
      continue;
    }
    const key = decisionKey(ref, attempt.given);
    if (settled.has(key)) continue;
    const group = groups.get(key) ?? { ref, item, attempts: [] };
    group.attempts.push(attempt);
    groups.set(key, group);
  }

  let accepted = 0;
  const items = new Map<string, UnreviewedItem>();
  for (const [key, { ref, item, attempts: rows }] of groups) {
    // Attempts arrive in time order. An answer given to both an old and the current revision is
    // read through its current attempts: those answered today's question.
    const current = rows.filter((row) => !revisionKnownMismatch(row, item));
    const latest = (current.length ? current : rows).at(-1)!;
    if (current.length && acceptedToday(item, latest.given)) {
      accepted += 1;
      continue;
    }
    if (queued.has(key)) continue;
    const old = rows.filter((row) => revisionKnownMismatch(row, item));
    const parts = current.length ? gradeParts(item, latest.given) : undefined;
    const entry = items.get(ref) ?? { ref, item, rejected: [] };
    entry.rejected.push({
      given: latest.given,
      count: rows.length,
      latestAt: iso(rows.at(-1)!.ts),
      oldRevisions: [...new Set(old.map((row) => row.itemRevision!))].sort((a, b) => a - b),
      regraded: current.length > 0,
      ...(parts
        ? { failedParts: parts.filter((part) => !part.ok).map(({ ok: _ok, ...part }) => part) }
        : {}),
      ...(latest.correctParts !== undefined && latest.totalParts !== undefined
        ? { loggedParts: { correct: latest.correctParts, total: latest.totalParts } }
        : {}),
    });
    items.set(ref, entry);
  }

  const listed = [...items.values()];
  for (const entry of listed)
    entry.rejected.sort(
      (a, b) => b.latestAt.localeCompare(a.latestAt) || a.given.localeCompare(b.given),
    );
  listed.sort(
    (a, b) =>
      b.rejected[0]!.latestAt.localeCompare(a.rejected[0]!.latestAt) || a.ref.localeCompare(b.ref),
  );
  return {
    ...(since === undefined ? {} : { since: iso(since).slice(0, 10) }),
    byType: REJECTION_TYPES.map((type) => {
      const own = listed.filter(({ item }) => item.type === type).flatMap((row) => row.rejected);
      return {
        type,
        distinct: own.length,
        attempts: own.reduce((sum, row) => sum + row.count, 0),
      };
    }),
    acceptedToday: accepted,
    unresolved,
    ...(list ? { items: listed } : {}),
  };
}

function focusSignals(
  attempts: AuditAttempt[],
  exportedAt: number,
  limit: number,
  excluded: Set<string>,
  refocused: Map<string, string | undefined>,
  current: RevisionLookup,
): FocusSignal[] {
  const groups = new Map<string, AuditAttempt[]>();
  for (const attempt of attempts) {
    if (!isVerifiedEvidence(attempt)) continue;
    // Same rule as `focusStats`, imported rather than restated: this table is the decision
    // surface for drill authoring and `weakFocuses` is what training acts on, so the two must
    // agree about what counts. A pretest is answered before the lesson and all 96 pretest
    // items are `mc` — easy recognition padding a production signal.
    if (isPretestAttempt(attempt)) continue;
    // Likewise imported: an attempt against a revision that no longer exists answered a
    // question today's item does not ask, so its result is not evidence about the tag.
    if (isRetiredRevision(attempt, current)) continue;
    const key = attemptKey(attempt);
    if (excluded.has(key)) continue;
    // A confirm-ruled attempt carries the attribution today's grader gives it, never
    // the tag an older grader stored — see the `refocused` contract in gradingReview.
    const focus = refocused.has(key) ? refocused.get(key) : attempt.focus;
    if (!focus) continue;
    groups.set(focus, [...(groups.get(focus) ?? []), attempt]);
  }
  const recentStart = exportedAt - RECENT_DAYS * DAY;
  return [...groups.entries()]
    .map(([focus, rows]): FocusSignal | undefined => {
      const ordered = [...rows].sort((a, b) => a.ts - b.ts);
      const wrong = ordered.filter((row) => !row.correct);
      if (!wrong.length) return undefined;
      const lastWrong = wrong.at(-1)!;
      const recentWrong = wrong.filter((row) => row.ts >= recentStart).length;
      const probeWrong = wrong.filter((row) => /(^|\/)probe-/.test(row.setId)).length;
      const distinctWrongItems = new Set(wrong.map((row) => itemRef(row.setId, row.itemId))).size;
      const persistent = distinctWrongItems >= 2 && (recentWrong > 0 || probeWrong > 0);
      return {
        focus,
        status: persistent ? 'persistent' : 'historical',
        attempts: ordered.length,
        wrong: wrong.length,
        recentWrong,
        distinctWrongItems,
        probeWrong,
        recovered: ordered.some((row) => row.ts > lastWrong.ts && row.correct),
        lastWrongAt: iso(lastWrong.ts),
      };
    })
    .filter((row): row is FocusSignal => row !== undefined)
    .sort(
      (a, b) =>
        Number(b.status === 'persistent') - Number(a.status === 'persistent') ||
        b.recentWrong - a.recentWrong ||
        b.probeWrong - a.probeWrong ||
        b.wrong - a.wrong ||
        a.focus.localeCompare(b.focus),
    )
    .slice(0, limit);
}

/** Formen card evidence: grades and lapses, split by the kind of form asked. */
export interface FormenSummary {
  graded: number;
  lapses: number;
  withLapses: number;
  /** a noun's plural */
  nouns: { cards: number; lapses: number };
  /** a strong or mixed verb's Präsens, Präteritum and Perfekt */
  verbs: { cards: number; lapses: number };
  /** headwords with at least one Formen lapse, most lapses first (top DEFAULT_LIMIT) */
  topLapsed: Array<{ deck: string; headword: string; lapses: number; reps: number }>;
}

/** Muster card evidence per kind: grades and lapses, and the most-lapsed entries. */
export interface MusterSummary {
  graded: number;
  byKind: Array<{ kind: string; cards: number; lapses: number; withLapses: number }>;
  /** entries with at least one lapse, most lapses first (top DEFAULT_LIMIT) */
  topLapsed: Array<{ kind: string; deck: string; entry: string; lapses: number; reps: number }>;
}

/** Every Muster deck's kind, read from content/muster/ (absent directory: none). */
export function loadMusterKinds(root: string): Record<string, string> {
  const dir = join(root, 'content', 'muster');
  if (!existsSync(dir)) return {};
  const kinds: Record<string, string> = {};
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.yaml'))) {
    const data = YAML.parse(readFileSync(join(dir, file), 'utf8')) as {
      id?: string;
      kind?: string;
    };
    if (data.id && data.kind) kinds[data.id] = data.kind;
  }
  return kinds;
}

/**
 * Card identity is `<deck>::<de>::<direction>`, and a headword may itself contain `::`, so
 * everything between the first and last segment is the headword.
 */
function splitCardId(id: string): { deck: string; headword: string; direction: string } {
  const parts = id.split('::');
  return {
    deck: parts[0] ?? 'unknown',
    headword: parts.slice(1, -1).join('::') || '(unknown)',
    direction: parts.at(-1) ?? 'unknown',
  };
}

/** Cards of one family, by their stored id (`cardIdFamily`, src/lib/srs.ts). */
function cardsOfFamily(
  cards: Record<string, AuditCard>,
  family: 'vocab' | 'pattern',
): Record<string, AuditCard> {
  return Object.fromEntries(Object.entries(cards).filter(([id]) => cardIdFamily(id) === family));
}

function formenSummary(cards: Record<string, AuditCard>): FormenSummary {
  const summary: FormenSummary = {
    graded: 0,
    lapses: 0,
    withLapses: 0,
    nouns: { cards: 0, lapses: 0 },
    verbs: { cards: 0, lapses: 0 },
    topLapsed: [],
  };
  for (const [id, card] of Object.entries(cardsOfFamily(cards, 'pattern'))) {
    const { deck, headword, direction } = splitCardId(id);
    if (direction !== 'formen') continue;
    const cardLapses = card.lapses ?? 0;
    summary.graded += 1;
    summary.lapses += cardLapses;
    if (cardLapses > 0) summary.withLapses += 1;
    // A Formen card is built only for a noun or a verb, and the id keeps the headword as
    // authored: a German noun is capitalised, a verb's infinitive is not.
    const kind = headword[0] !== headword[0]?.toLowerCase() ? summary.nouns : summary.verbs;
    kind.cards += 1;
    kind.lapses += cardLapses;
    if (cardLapses > 0)
      summary.topLapsed.push({ deck, headword, lapses: cardLapses, reps: card.reps ?? 0 });
  }
  summary.topLapsed = summary.topLapsed
    .sort(
      (a, b) =>
        b.lapses - a.lapses || a.headword.localeCompare(b.headword) || a.deck.localeCompare(b.deck),
    )
    .slice(0, DEFAULT_LIMIT);
  return summary;
}

/** Muster cards (`::muster`), per kind; a deck no longer in content/muster/ reports as `unknown`. */
function musterSummary(
  cards: Record<string, AuditCard>,
  kinds: Record<string, string> = {},
): MusterSummary {
  const byKind = new Map<
    string,
    { kind: string; cards: number; lapses: number; withLapses: number }
  >();
  const topLapsed: MusterSummary['topLapsed'] = [];
  let graded = 0;
  for (const [id, card] of Object.entries(cardsOfFamily(cards, 'pattern'))) {
    const { deck, headword, direction } = splitCardId(id);
    if (direction !== 'muster') continue;
    const kind = kinds[deck] ?? 'unknown';
    const cardLapses = card.lapses ?? 0;
    graded += 1;
    const row = byKind.get(kind) ?? { kind, cards: 0, lapses: 0, withLapses: 0 };
    row.cards += 1;
    row.lapses += cardLapses;
    if (cardLapses > 0) {
      row.withLapses += 1;
      topLapsed.push({ kind, deck, entry: headword, lapses: cardLapses, reps: card.reps ?? 0 });
    }
    byKind.set(kind, row);
  }
  const order: readonly string[] = MUSTER_KINDS;
  const rank = (kind: string) => (order.includes(kind) ? order.indexOf(kind) : order.length);
  return {
    graded,
    byKind: [...byKind.values()].sort(
      (a, b) => rank(a.kind) - rank(b.kind) || a.kind.localeCompare(b.kind),
    ),
    topLapsed: topLapsed
      .sort(
        (a, b) =>
          b.lapses - a.lapses || a.entry.localeCompare(b.entry) || a.deck.localeCompare(b.deck),
      )
      .slice(0, DEFAULT_LIMIT),
  };
}

/** The vocabulary family's card evidence; Formen cards are `formenSummary`'s. */
function cardSummary(allCards: Record<string, AuditCard>) {
  const cards = cardsOfFamily(allCards, 'vocab');
  const directions = new Map<string, { direction: string; cards: number; lapses: number }>();
  const decks = new Map<string, { deck: string; cards: number; lapses: number }>();
  const needingReview: ProgressAudit['cards']['needingReview'] = [];
  /**
   * The rule counts lapses per *lexeme*, and a handful of legacy headwords own two
   * production cards because they appear in two decks (`scripts/validate.ts` allows five:
   * wohnen, kommen, sprechen, Arzt, Ärztin). Testing the threshold card by card drops a
   * lexeme whose two histories carry one lapse each, which is not a hypothetical — in
   * progress/vitaly/2026-07-26.json `kommen` sits at exactly that: two production cards,
   * one lapse apiece, invisible to a per-card test and due for review under the program's.
   * So production cards are pooled by headword first. For the 99% singleton case the pooled
   * row is identical to the card's own; only a duplicated headword merges, and its row then
   * names both decks, because reviewing that lexeme means reviewing both entries.
   */
  const production = new Map<
    string,
    {
      decks: Set<string>;
      lapses: number;
      reps: number;
      stability?: number;
    }
  >();
  let lapses = 0;
  let withLapses = 0;
  for (const [id, card] of Object.entries(cards)) {
    const { deck, headword, direction } = splitCardId(id);
    const cardLapses = card.lapses ?? 0;
    lapses += cardLapses;
    if (cardLapses > 0) withLapses += 1;
    if (direction === PRODUCTION_DIRECTION) {
      const row = production.get(headword) ?? { decks: new Set<string>(), lapses: 0, reps: 0 };
      row.decks.add(deck);
      row.lapses += cardLapses;
      row.reps += card.reps ?? 0;
      // The least consolidated of the two is the one worth reporting.
      if (card.stability !== undefined)
        row.stability =
          row.stability === undefined ? card.stability : Math.min(row.stability, card.stability);
      production.set(headword, row);
    }
    const dir = directions.get(direction) ?? { direction, cards: 0, lapses: 0 };
    dir.cards += 1;
    dir.lapses += cardLapses;
    directions.set(direction, dir);
    const deckRow = decks.get(deck) ?? { deck, cards: 0, lapses: 0 };
    deckRow.cards += 1;
    deckRow.lapses += cardLapses;
    decks.set(deck, deckRow);
  }
  for (const [headword, row] of production) {
    if (row.lapses < LAPSE_REVIEW_THRESHOLD) continue;
    needingReview.push({
      deck: [...row.decks].sort().join(' + '),
      headword,
      direction: PRODUCTION_DIRECTION,
      lapses: row.lapses,
      reps: row.reps,
      stability: row.stability,
    });
  }
  return {
    graded: Object.keys(cards).length,
    lapses,
    withLapses,
    byDirection: [...directions.values()].sort((a, b) => a.direction.localeCompare(b.direction)),
    byDeck: [...decks.values()]
      .sort((a, b) => b.lapses - a.lapses || b.cards - a.cards || a.deck.localeCompare(b.deck))
      .slice(0, DEFAULT_LIMIT),
    // Not truncated: the whole point is that the tail is the work-list. Sorted by lapses,
    // then by ascending stability — the two cards at the same lapse count are not equally
    // urgent, and the one that has not stabilized is the one to open first.
    needingReview: needingReview.sort(
      (a, b) =>
        b.lapses - a.lapses ||
        (a.stability ?? Infinity) - (b.stability ?? Infinity) ||
        a.deck.localeCompare(b.deck) ||
        a.headword.localeCompare(b.headword),
    ),
  };
}

/**
 * What a single probe attempt says about the competence it was aimed at.
 *
 * `correct` is whole-sentence flawlessness, and that is *not* the retention question. A probe of
 * `akkusativ-artikel` whose article is right and whose noun is misspelled is evidence that the
 * accusative survived the interval — the sentence failed, the competence did not. So the three
 * outcomes are kept apart at the source and both the pooled counters and the per-competence table
 * read them from here, so the two can never drift into disagreeing about the same attempt.
 *
 * `retained` therefore means "the target survived", not "nearly right": it is exactly the case
 * where `gradeTranslation` refused to attribute the miss to the item's own focus tag.
 *
 * Except where the item authors `focus_evidence`: then the predicates decide, as they do in
 * `Translate.tsx`, because `key_tokens` cannot attribute a token the learner *added*. Without them
 * the smuggled *zu* in `ich lasse meine Wohnung zu putzen` leaves both pins intact and reads as the
 * `lassen` bracket surviving. An attempt logged before its item had predicates carries no stored
 * verdict, so it is re-read through them here — the same replay, under the same revision gate,
 * that already re-reads it through today's `key_tokens`.
 */
type ProbeVerdict = 'correct' | 'retained' | 'failed' | 'unknown';

/** The item types with no `key_tokens`, whose predicates read the sentence the learner built. */
const ISLAND_TYPES = new Set(['cloze', 'order', 'table']);

function classifyProbe(attempt: AuditAttempt, item: CatalogItem | undefined): ProbeVerdict {
  if (!attempt.correct && attempt.focusEvidence) return attempt.focusEvidence;
  // A cloze, order or table miss logged before its item had predicates: re-read through them, as
  // `islandAttribution` would read it today, against the sentence the learner built.
  if (
    !attempt.correct &&
    item?.focus &&
    item.focus_evidence &&
    ISLAND_TYPES.has(attempt.itemType) &&
    !revisionKnownMismatch(attempt, item)
  ) {
    const { retained = [], failed = [], case_sensitive } = item.focus_evidence;
    const response =
      attempt.itemType === 'cloze' && item.text
        ? fillCloze(item.text, attempt.given.split(' / '))
        : attempt.given;
    return evaluateFocusEvidence(response, false, { retained, failed, case_sensitive });
  }
  if (attempt.itemType === 'translate' && item?.answer && !revisionKnownMismatch(attempt, item)) {
    const verdict = gradeTranslation(attempt.given, currentSpec(item));
    if (verdict.kind !== 'wrong') return 'correct';
    if (item.focus && item.focus_evidence) {
      const { retained = [], failed = [], case_sensitive } = item.focus_evidence;
      return evaluateFocusEvidence(spelledLikeItem(attempt.given, currentSpec(item)), false, {
        retained,
        failed,
        case_sensitive,
      });
    }
    return verdict.focus ? 'failed' : 'retained';
  }
  if (attempt.correct) return 'correct';
  return attempt.focus ? 'failed' : 'retained';
}

/**
 * How many probe attempts a competence needs before its retention percentage is worth reading.
 *
 * A family serves **one variant per interval**, so a competence carried by a single family can
 * never exceed one attempt per scheduled interval. Anything above that floor would make the gate
 * permanently unreadable rather than merely unmet: at the A1 cohort's current depth a floor of 4
 * leaves exactly one of eight competences readable, and the seven excluded ones are not weak
 * evidence — they are the instrument working as designed, mid-schedule.
 *
 * Below the floor a competence is reported as pending and left out of the percentage. It is never
 * counted as a pass: 2/2 is not 100% retention, it is two data points.
 */
const PROBE_READABLE_MIN = PROBE_INTERVALS_DAYS.length;

/** The A1 retention gate, in percent. Stated here so the report and the roadmap cite one number. */
const RETENTION_BAR = 80;

export interface CompetenceRetention {
  level: string;
  focus: string | undefined;
  label: string;
  families: number;
  attempts: number;
  correct: number;
  retained: number;
  failed: number;
  unknown?: number;
  /** (correct + retained) / attempts — the share where the target survived the interval */
  retentionPct: number;
  /** the longest interval this competence has actually been probed at, in days */
  maxElapsedDays: number;
  readable: boolean;
  /**
   * Survival split by item type, so a format effect cannot hide inside the pooled figure.
   *
   * A competence probed by two families of different type is measured through two response
   * demands, and they are not equally hard: a `translate` probe asks the learner to build the
   * whole sentence, while a `cloze` probe hands over the frame and asks only for the graded
   * token. Pooling them is the right headline — it is the more robust estimate — but pooling
   * them *silently* would let the number rise when a second, easier format is added and read
   * as improved retention. Reporting the split means a jump in the percentage can always be
   * checked against the mix that produced it.
   */
  formats: Record<string, { attempts: number; survived: number; unknown: number }>;
}

/**
 * Can this competence still become readable, and by when?
 *
 * The retention gate is read on a fixed date, and a competence below
 * `PROBE_READABLE_MIN` is excluded from the verdict rather than counted as a pass. So the
 * question that decides whether the gate can be read at all is not "what is the retention
 * percentage" but "how many competences can hold three attempts by then" — and that is
 * answerable **now**, from arming timestamps and the interval schedule alone, without
 * assuming anything about how often the learner studies.
 *
 * Two ceilings, because they fail for different reasons and have different remedies:
 *
 * - `ceilingEver` = families × intervals. A competence carried by one family caps at
 *   exactly three attempts, so it is readable only if all three are actually taken; it has
 *   no margin for a missed probe. The remedy is a second family, which is authoring work.
 * - `ceilingByTarget` counts only the intervals whose due date has arrived by the target.
 *   A family armed eight days ago cannot have served its 21-day probe, whatever anyone
 *   does. The remedy is time, or a target further out — never effort.
 *
 * A row where `ceilingByTarget < PROBE_READABLE_MIN` is **structurally unreachable**: no
 * amount of studying makes it readable by that date. Reporting that separately from
 * "pending" matters, because the two look identical in the retention table and only one of
 * them is something the learner can act on.
 */
export interface CompetenceReadability {
  level: string;
  focus: string | undefined;
  label: string;
  families: number;
  /** probe attempts logged so far */
  attempts: number;
  /** most attempts this competence could ever hold: families × scheduled intervals */
  ceilingEver: number;
  /** most it could hold by the projection target, given each family's arming date */
  ceilingByTarget: number;
  /** probes of this competence that are due and unanswered right now */
  dueNow: number;
  /**
   * How many of this competence's families have never armed — their topic has not been
   * practised. Their share of `ceilingByTarget` assumes arming on the snapshot date, so a
   * row with unarmed families is reporting what is reachable *if the lesson is opened now*.
   */
  unarmedFamilies: number;
  readableToday: boolean;
  /** false when the schedule alone rules it out by the target date */
  reachableByTarget: boolean;
}

function delayedSummary(
  attempts: AuditAttempt[],
  catalog: Map<string, CatalogItem>,
  at: number,
  projectTo: number,
) {
  const firstByItem = new Map<string, number>();
  for (const attempt of attempts) {
    if (!isVerifiedEvidence(attempt)) continue;
    const ref = itemRef(attempt.setId, attempt.itemId);
    firstByItem.set(ref, Math.min(firstByItem.get(ref) ?? attempt.ts, attempt.ts));
  }
  const delayed = attempts.filter(
    (attempt) =>
      isVerifiedEvidence(attempt) &&
      attempt.ts - (firstByItem.get(itemRef(attempt.setId, attempt.itemId)) ?? attempt.ts) >=
        2 * DAY,
  );
  const probes = attempts.filter(
    (attempt) => /(^|\/)probe-/.test(attempt.setId) && isVerifiedEvidence(attempt),
  );
  const sets = new Map<
    string,
    {
      setId: string;
      topicId: string;
      role?: string;
      arming?: string[];
      retired?: boolean;
      items: Array<{ id: string; outcomes: string[]; focus?: string; type?: string }>;
    }
  >();
  for (const item of catalog.values()) {
    if (!item.topic || !item.role) continue;
    const set = sets.get(item.setId) ?? {
      setId: item.setId,
      topicId: item.topic,
      role: item.role,
      arming: item.arming,
      retired: item.retired,
      items: [],
    };
    set.items.push({
      id: item.id,
      outcomes: item.outcomes ?? [],
      focus: item.focus,
      type: item.type,
    });
    sets.set(item.setId, set);
  }
  const families = probeFamilies([...sets.values()]);
  const schedulableAttempts: Attempt[] = attempts.map((attempt) => ({
    ...attempt,
    responseMode: attempt.responseMode as Attempt['responseMode'],
    practice: undefined,
  }));
  // Arming timestamps, computed once: the pooled classification, the per-competence depth and the
  // actual-interval distribution all need them, and `armedAt` walks the whole attempt log.
  const armedByFamily = new Map<string, number | undefined>();
  for (const family of families) {
    armedByFamily.set(family.setId, armedAt(family, schedulableAttempts));
  }
  const familiesPerCompetence = new Map<string, Set<string>>();

  let currentCorrect = 0;
  let focusRetained = 0;
  let focusFailed = 0;
  let focusUnknown = 0;
  const competences = new Map<string, CompetenceRetention>();
  for (const attempt of probes) {
    const item = catalog.get(itemRef(attempt.setId, attempt.itemId));
    const verdict = classifyProbe(attempt, item);
    if (verdict === 'correct') currentCorrect += 1;
    else if (verdict === 'failed') focusFailed += 1;
    else if (verdict === 'retained') focusRetained += 1;
    else focusUnknown += 1;

    // Level comes off the set-id directory, the same convention `getCheckpoints()` uses. The
    // retention gate is per level, and a figure pooled across levels cannot answer it.
    const level = attempt.setId.split('/')[0]!.toUpperCase();
    // The instrument's own declaration, not the stored attempt tag: a historical tag may come from
    // an older scorer, and grouping by it would sort the same item into two competences.
    const focus = item?.focus ?? attempt.focus;
    const label = focus ?? item?.outcomes?.[0] ?? '(unattributed outcome)';
    const key = `${level}\u0000${label}`;
    const row = competences.get(key) ?? {
      level,
      focus,
      label,
      families: 0,
      attempts: 0,
      correct: 0,
      retained: 0,
      failed: 0,
      retentionPct: 0,
      maxElapsedDays: 0,
      readable: false,
      formats: {} as Record<string, { attempts: number; survived: number; unknown: number }>,
    };
    row.attempts += 1;
    if (verdict === 'unknown') row.unknown = (row.unknown ?? 0) + 1;
    else row[verdict] += 1;
    // Same rule as `focus` above: the instrument's own declaration, not the stored attempt.
    //
    // An `unknown` verdict is outside this split entirely, on the same logic as the pooled
    // retention percentage above: it is a measurement the instrument declined to make, not a
    // failure. Counting it in the denominator alone rendered one unmeasured response as
    // `translate 0/1` — which reads as the weakest format in the table and would send drill
    // authoring after the wrong response mode.
    const type = item?.type ?? attempt.itemType;
    const fmt = (row.formats[type] ??= { attempts: 0, survived: 0, unknown: 0 });
    if (verdict === 'unknown') fmt.unknown += 1;
    else {
      fmt.attempts += 1;
      if (verdict === 'correct' || verdict === 'retained') fmt.survived += 1;
    }
    const armed = armedByFamily.get(attempt.setId);
    if (armed !== undefined) {
      row.maxElapsedDays = Math.max(row.maxElapsedDays, Math.round((attempt.ts - armed) / DAY));
    }
    competences.set(key, row);
    const seen = familiesPerCompetence.get(key) ?? new Set<string>();
    seen.add(attempt.setId);
    familiesPerCompetence.set(key, seen);
  }
  const byCompetence = [...competences.entries()]
    .map(([key, row]) => ({
      ...row,
      families: familiesPerCompetence.get(key)?.size ?? 0,
      retentionPct:
        row.attempts - (row.unknown ?? 0)
          ? Math.round((100 * (row.correct + row.retained)) / (row.attempts - (row.unknown ?? 0)))
          : 0,
      // An untagged family cannot fail its target by construction — `classifyProbe` has no tag to
      // attribute a miss to, so every miss lands in `retained` and the row reads 100%. That is an
      // instrument gap, not retention, so it is never readable however many attempts it holds.
      readable: row.focus !== undefined && row.attempts - (row.unknown ?? 0) >= PROBE_READABLE_MIN,
    }))
    .sort((a, b) => a.level.localeCompare(b.level) || (a.focus ?? '').localeCompare(b.focus ?? ''));

  const owed = dueProbes(families, schedulableAttempts, at);
  const takenPerDay = new Map<string, number>();
  for (const attempt of probes) {
    const day = iso(attempt.ts).slice(0, 10);
    takenPerDay.set(day, (takenPerDay.get(day) ?? 0) + 1);
  }
  // The intervals that actually elapsed, derived exactly the way the scheduler sees them:
  // arming timestamp → probe attempt, per family, from the attempt log alone.
  const intervalCounts = new Map<number, number>();
  for (const family of families) {
    const armed = armedByFamily.get(family.setId);
    if (armed === undefined) continue;
    for (const taken of probeAttempts(family, schedulableAttempts)) {
      const days = Math.round((taken.ts - armed) / DAY);
      intervalCounts.set(days, (intervalCounts.get(days) ?? 0) + 1);
    }
  }
  const actualIntervals = [...intervalCounts.entries()]
    .map(([days, count]) => ({ days, count }))
    .sort((a, b) => a.days - b.days);

  // Readability projection. Built over ALL families, not only those with attempts: a
  // competence whose family has never been probed is precisely the one at risk of being
  // unreadable on the gate date, and it is invisible in the retention table by
  // construction (that table is keyed off attempts).
  const dueSetIds = new Set(owed.map((probe) => probe.family.setId));
  const readability = new Map<string, CompetenceReadability>();
  for (const family of families) {
    // The family's competence is its variants' shared focus — one per family, which the
    // validator enforces precisely so this reads unambiguously. Taken from the catalog
    // rather than from an attempt, for the same reason the retention rows are.
    const focus = family.items
      .map((item) => catalog.get(itemRef(family.setId, item.id))?.focus)
      .find((tag) => tag !== undefined);
    const label = focus ?? family.outcomes[0] ?? '(unattributed outcome)';
    const level = family.setId.split('/')[0]!.toUpperCase();
    const key = `${level}\u0000${label}`;
    const row = readability.get(key) ?? {
      level,
      focus,
      label,
      families: 0,
      attempts: 0,
      ceilingEver: 0,
      ceilingByTarget: 0,
      dueNow: 0,
      unarmedFamilies: 0,
      readableToday: false,
      reachableByTarget: false,
    };
    row.families += 1;
    row.ceilingEver += PROBE_INTERVALS_DAYS.length;
    const armed = armedByFamily.get(family.setId);
    // An unarmed family has not started its schedule, but that is a *conditional* ceiling,
    // not a closed door: the topic has simply never been practised, and practising it today
    // arms the clock today. Counting it as zero would report "unreachable by date" for a
    // competence the learner could still reach by opening the lesson — the opposite of
    // actionable. So an unarmed family is projected from the snapshot date, the earliest it
    // could arm, and the row says how many of its families that assumption covers.
    if (armed === undefined) row.unarmedFamilies += 1;
    const start = armed ?? at;
    row.ceilingByTarget += PROBE_INTERVALS_DAYS.filter(
      (days) => start + days * DAY <= projectTo,
    ).length;
    row.attempts += probeAttempts(family, schedulableAttempts).length;
    if (dueSetIds.has(family.setId)) row.dueNow += 1;
    readability.set(key, row);
  }
  const byReadability = [...readability.values()]
    .map((row) => ({
      ...row,
      readableToday: row.focus !== undefined && row.attempts >= PROBE_READABLE_MIN,
      // An untagged family can never fail its target, so it is never readable however many
      // attempts it holds — the same exclusion the retention rows make, applied here so a
      // projection cannot promise readability the verdict will refuse.
      reachableByTarget: row.focus !== undefined && row.ceilingByTarget >= PROBE_READABLE_MIN,
    }))
    .sort((a, b) => a.level.localeCompare(b.level) || (a.focus ?? '').localeCompare(b.focus ?? ''));

  return {
    attempts: delayed.length,
    correct: delayed.filter((attempt) => attempt.correct).length,
    probes: {
      attempts: probes.length,
      loggedCorrect: probes.filter((attempt) => attempt.correct).length,
      currentCorrect,
      focusRetained,
      focusFailed,
      ...(focusUnknown > 0 ? { focusUnknown } : {}),
      byCompetence,
      byReadability,
      projectTo: iso(projectTo).slice(0, 10),
      dueNow: owed.length,
      overdue: owed.filter((probe) => probe.overdueDays > 0).length,
      maxOverdueDays: Math.max(0, ...owed.map((probe) => probe.overdueDays)),
      maxTakenInOneDay: Math.max(0, ...takenPerDay.values()),
      actualIntervals,
    },
  };
}

export function buildAudit(snapshot: AuditSnapshot, options: AuditOptions): ProgressAudit {
  const now = options.now ?? Date.now();
  const limit = options.limit ?? DEFAULT_LIMIT;
  const exportedAt = Date.parse(snapshot.exportedAt);
  if (!Number.isFinite(exportedAt)) throw new Error('Snapshot exportedAt is missing or invalid.');
  const attempts = [...snapshot.attempts].sort(compareAttempts);
  const review = gradingReview(attempts, options.catalog, options.decisions ?? []);
  const withCatalog = attempts.flatMap((attempt) => {
    const item = options.catalog.get(itemRef(attempt.setId, attempt.itemId));
    return item ? [{ attempt, item }] : [];
  });
  const writing = attempts.filter((attempt) => attempt.practice?.kind === 'writing');
  const cycleByTopic: Record<string, string> = {
    'reisen-verkehr': '1 · Reisen + Einkaufen',
    'einkaufen-reklamation': '1 · Reisen + Einkaufen',
    'gesundheit-arzttermin': '2 · Gesundheit + Präpositionen',
    'verben-mit-praepositionen': '2 · Gesundheit + Präpositionen',
    'arbeit-beruf': '3 · Arbeit + Nebensätze',
    'nebensaetze-plaene': '3 · Arbeit + Nebensätze',
    'biografie-erfahrungen': '4 · Biografie + Freunde',
    'freunde-feste': '4 · Biografie + Freunde',
    'lernen-verstehen': '5 · Lernen + Ämter',
    'aemter-dienstleistungen': '5 · Lernen + Ämter',
  };
  let detail: ItemDetail | undefined;
  if (options.itemRef) {
    const parsed = parseItemRef(options.itemRef);
    const ref = itemRef(parsed.setId, parsed.itemId);
    detail = {
      ref,
      item: options.catalog.get(ref),
      attempts: attempts.filter(
        (attempt) => attempt.setId === parsed.setId && attempt.itemId === parsed.itemId,
      ),
    };
  }
  return {
    snapshot: {
      path: options.snapshotPath,
      version: snapshot.version,
      profile: snapshot.profile,
      exportedAt: snapshot.exportedAt,
      ageDays: Math.max(0, Math.floor((now - exportedAt) / DAY)),
      stale: now - exportedAt > 7 * DAY,
    },
    counts: {
      attempts: attempts.length,
      cards: Object.keys(snapshot.cards).length,
      sessions: snapshot.sessions?.length ?? 0,
      topics: Object.keys(snapshot.topics ?? {}).length,
      readings: attempts.filter((attempt) => attempt.setId.startsWith('reading:')).length,
      gradingReviewExcluded: review.excluded.size,
      revisionKnown: attempts.filter((attempt) => attempt.itemRevision !== undefined).length,
      revisionMismatch: withCatalog.filter(({ attempt, item }) =>
        revisionKnownMismatch(attempt, item),
      ).length,
      writingRevisions: writing.length,
      writingChanged: writing.filter(
        (attempt) =>
          attempt.practice?.kind === 'writing' &&
          normalizeTranslation(attempt.practice.draft ?? '') !==
            normalizeTranslation(attempt.practice.revision ?? ''),
      ).length,
    },
    byItemType: performance(attempts, (attempt) => attempt.itemType || 'unknown'),
    byResponseMode: performance(
      attempts,
      (attempt) => attempt.responseMode ?? 'unknown (historical)',
    ),
    byTopic: performance(
      attempts,
      (attempt) =>
        options.catalog.get(itemRef(attempt.setId, attempt.itemId))?.topic ?? attempt.setId,
    )
      .sort((a, b) => b.attempts - a.attempts || a.name.localeCompare(b.name))
      .slice(0, limit),
    byCycle: performance(
      attempts.filter((attempt) => {
        const topic = options.catalog.get(itemRef(attempt.setId, attempt.itemId))?.topic;
        return !!topic && !!cycleByTopic[topic];
      }),
      (attempt) => {
        const topic = options.catalog.get(itemRef(attempt.setId, attempt.itemId))?.topic ?? '';
        return cycleByTopic[topic] ?? 'other';
      },
    ),
    cards: cardSummary(snapshot.cards),
    formen: formenSummary(snapshot.cards),
    muster: musterSummary(snapshot.cards, options.musterKinds),
    delayed: delayedSummary(
      attempts,
      options.catalog,
      exportedAt,
      options.projectTo ??
        exportedAt + PROBE_INTERVALS_DAYS[PROBE_INTERVALS_DAYS.length - 1]! * DAY,
    ),
    sessionWorkload: {
      sessions: snapshot.sessions?.length ?? 0,
      averageReviewed: snapshot.sessions?.length
        ? snapshot.sessions.reduce((sum, session) => sum + (session.reviewed ?? 0), 0) /
          snapshot.sessions.length
        : 0,
      averageTrained: snapshot.sessions?.length
        ? snapshot.sessions.reduce((sum, session) => sum + session.trained, 0) /
          snapshot.sessions.length
        : 0,
    },
    // Never capped: a queue that hides rows cannot drain — the top-10 display cap is
    // how "fourteen queued renderings" shipped as a plan while 32 existed. Decided
    // rows leave the section, so it shrinks naturally instead.
    gradingCandidates: review.candidates,
    gradingDecisions: {
      ruled: review.ruled,
      undecided: review.undecided,
      orphaned: review.orphaned,
    },
    unreviewedRejections: unreviewedRejections(
      attempts,
      options.catalog,
      options.decisions ?? [],
      review.candidates,
      options.rejections,
    ),
    // An item missing from the catalog resolves to `undefined`, not 1 — unknown is never a
    // mismatch, and `?? 1` here would retire every pre-`revision` attempt on a deleted item.
    focusSignals: focusSignals(
      attempts,
      exportedAt,
      limit,
      review.excluded,
      review.refocused,
      (setId, itemId) => {
        const item = options.catalog.get(itemRef(setId, itemId));
        return item ? (item.revision ?? 1) : undefined;
      },
    ),
    feedback: snapshot.feedback ?? {},
    ...(snapshot.lid?.answers.length
      ? { lid: lidSummary(snapshot.lid, requireLidContext(options.lid), exportedAt, limit) }
      : {}),
    ...(detail ? { detail } : {}),
  };
}

function requireLidContext(context: LidAuditContext | undefined): LidAuditContext {
  if (!context)
    throw new Error('The snapshot holds LiD answers; pass the LiD bank and topics (options.lid).');
  return context;
}

const md = (value: unknown) =>
  String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * One line per authored prompt half, labelled by language.
 *
 * Labelled rather than merged, and never collapsed to one line, because which half the
 * learner saw is the whole point — see `promptHalves`. A single-half item still prints its
 * label, so an unlabelled prompt can never be mistaken for "the prompt".
 */
const promptLines = (prompts: PromptHalves): string[] => {
  const lines = halfLines('Prompt', prompts);
  return lines.length ? lines : ['Prompt: —'];
};

const halfLines = (label: string, halves: AuthoredHalves = {}): string[] =>
  (['en', 'ru', 'uk', 'de'] as const)
    .filter((lang) => halves[lang])
    .map((lang) => `${label} (${lang}): ${md(halves[lang])}`);

function performanceTable(rows: PerformanceRow[]): string[] {
  return [
    '| Kind | Attempts | Verified | Score |',
    '| --- | ---: | ---: | ---: |',
    ...rows.map(
      (row) =>
        `| ${md(row.name)} | ${row.attempts} | ${row.verified} | ${pct(row.score, row.possible)} |`,
    ),
  ];
}

/**
 * The A1 retention gate, rendered so it can be read rather than inferred.
 *
 * Deliberately reports two different things and keeps them apart: the retention percentage over
 * competences with enough evidence to have one, and a named list of the competences that do not
 * yet. Folding the second group into the first — in either direction — is how a mid-schedule
 * instrument comes to look like a verdict.
 */
/** `translate 3/6 · cloze 2/2` — survived/attempts per response format, hardest format first. */
function formatSplit(row: CompetenceRetention): string {
  return Object.entries(row.formats)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
      ([type, { attempts, survived, unknown }]) =>
        `${type} ${survived}/${attempts}${unknown ? ` (+${unknown} unknown)` : ''}`,
    )
    .join(' · ');
}

function retentionSection(rows: CompetenceRetention[]): string[] {
  if (!rows.length) return [];
  const out = [
    '## Retention by competence',
    '',
    'A probe is *retained* when the graded target survived the interval, whether or not the rest ' +
      'of the sentence did. Readable = at least ' +
      PROBE_READABLE_MIN +
      ' attempts (one per ' +
      'scheduled interval); below that the row is pending and is excluded from the verdict ' +
      'rather than counted as a pass.',
    '',
    '| Level | Competence | Families | n | Correct | Retained | Failed | Unknown | Retention | Max delay | By format | Readable |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |',
    ...rows.map(
      (row) =>
        `| ${md(row.level)} | ${md(row.label)} | ${row.families} | ${row.attempts} ` +
        `| ${row.correct} | ${row.retained} | ${row.failed} | ${row.unknown ?? 0} | ${row.retentionPct}% ` +
        `| ${row.maxElapsedDays}d | ${md(formatSplit(row))} | ${row.readable ? 'yes' : 'pending'} |`,
    ),
    '',
  ];
  if (rows.some((row) => Object.keys(row.formats).length > 1)) {
    out.push(
      '*Mixed-format rows above:* a `cloze` probe hands the learner the sentence frame and asks ' +
        'only for the graded token, while a `translate` probe asks them to build the whole ' +
        'sentence. The pooled percentage is the more robust estimate and stays the headline, but ' +
        'read a rise against the split before reading it as improved retention.',
      '',
    );
  }
  for (const level of [...new Set(rows.map((row) => row.level))].sort()) {
    const own = rows.filter((row) => row.level === level);
    const readable = own.filter((row) => row.readable);
    const passing = readable.filter((row) => row.retentionPct >= RETENTION_BAR);
    const untagged = own.filter((row) => row.focus === undefined);
    out.push(
      readable.length
        ? `**${level}: ${passing.length}/${readable.length} readable competences at ` +
            `≥${RETENTION_BAR}% retention** ` +
            `(${own.length - readable.length} pending` +
            (untagged.length ? `, of which ${untagged.length} untagged — an instrument gap` : '') +
            ').'
        : `**${level}: no competence is readable yet** — all ${own.length} row(s) are below ` +
            `${PROBE_READABLE_MIN} attempts` +
            (untagged.length ? ` or carry no focus tag (${untagged.length})` : '') +
            '. The gate cannot be read at this depth.',
    );
  }
  out.push('');
  return out;
}

function readabilitySection(
  rows: CompetenceReadability[],
  projectTo: string,
  intervals: readonly number[],
): string[] {
  if (!rows.length) return [];
  const out = [
    '## Can the gate be read?',
    '',
    `Projected to **${projectTo}**. A competence enters the verdict only at ` +
      `${PROBE_READABLE_MIN} attempts, so before asking what the retention percentage is, ask ` +
      'how many competences can hold that many by then. This is derived from arming dates and ' +
      'the scheduled intervals alone — it assumes nothing about how often the learner studies.',
    '',
    '| Level | Competence | Families | n now | Max by date | Max ever | Due now | Verdict |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |',
    ...rows.map((row) => {
      const unarmed = row.unarmedFamilies
        ? ` (${row.unarmedFamilies} unarmed — needs the lesson opened)`
        : '';
      const verdict = row.readableToday
        ? 'readable'
        : row.focus === undefined
          ? 'untagged — never readable'
          : row.reachableByTarget
            ? `needs ${PROBE_READABLE_MIN - row.attempts} more${unarmed}`
            : `**unreachable by date**${unarmed}`;
      return (
        `| ${md(row.level)} | ${md(row.label)} | ${row.families} ` +
        `| ${row.attempts} | ${row.ceilingByTarget} | ${row.ceilingEver} | ${row.dueNow} ` +
        `| ${verdict} |`
      );
    }),
    '',
  ];
  for (const level of [...new Set(rows.map((row) => row.level))].sort()) {
    const own = rows.filter((row) => row.level === level);
    const readable = own.filter((row) => row.readableToday);
    const reachable = own.filter((row) => !row.readableToday && row.reachableByTarget);
    const blocked = own.filter((row) => !row.readableToday && !row.reachableByTarget);
    const owed = reachable.reduce(
      (sum, row) => sum + Math.max(0, PROBE_READABLE_MIN - row.attempts),
      0,
    );
    out.push(
      `**${level}: ${readable.length} readable now, ${reachable.length} still reachable by ` +
        `${projectTo}, ${blocked.length} not.** Reaching them needs ${owed} more probe ` +
        'attempt(s) to actually be taken.',
    );
  }
  out.push(
    '',
    'A row is *unreachable by date* when the schedule alone rules it out — a family armed ' +
      `eight days ago cannot have served its ${intervals[intervals.length - 1]}-day probe, ` +
      'whatever anyone does. That is a different problem from *needs N more*, which effort ' +
      'fixes, and the retention table shows both as "pending". A competence carried by one ' +
      `family caps at ${intervals.length} attempts ever, exactly the readability floor, so it ` +
      'has no margin for a probe that is never taken — widening that is authoring work, not ' +
      'study.',
    '',
  );
  return out;
}

/**
 * The per-entry lapse work-list, printed only behind `--lapses`. It is off by default
 * because this report is meant to stay compact, and on the day you need it you need every
 * row: it is a work-list, not a top-10. Every row is a production card by construction —
 * that is the rule's own scope — so the direction is stated once rather than columned.
 */
function lidSection(lid: LidAudit | undefined): string[] {
  if (!lid) return [];
  const share = (n: number, of: number) => `${n}/${of} (${pct(n, of)})`;
  return [
    '## Leben in Deutschland',
    '',
    `Coverage: ${lid.seen}/${lid.total} questions answered at least once — ${lid.secure} secure, ` +
      `${lid.shaky} shaky, ${lid.missed} missed; ${lid.due} due at export. ` +
      `${lid.answers} answer(s) in all.`,
    '',
    'Status reads one verdict per question per local day — right only if every answer that day ' +
      'was right, so a retry after a miss cannot rescue its day. Secure = right on the last two ' +
      'days it came up; shaky = right on the last, not yet twice; missed = wrong on the last. ' +
      'A module row covers all its questions; topic rows appear once one of theirs has been answered.',
    '',
    '| Module | Topic | Seen | Secure | Shaky | Missed |',
    '| --- | --- | ---: | ---: | ---: | ---: |',
    ...lid.byGroup.map(
      (row) =>
        `| ${row.topic === undefined ? `**${md(row.module)}**` : md(row.module)} | ` +
        `${row.topic === undefined ? 'all' : md(row.topic)} | ${row.seen}/${row.questions} | ` +
        `${share(row.secure, row.seen)} | ${row.shaky} | ${row.missed} |`,
    ),
    '',
    ...(lid.mostMissed.length
      ? [
          '| Most often wrong | Wrong / answers | Question |',
          '| --- | ---: | --- |',
          ...lid.mostMissed.map(
            (row) => `| ${md(row.id)} | ${row.wrong}/${row.answers} | ${md(row.question)} |`,
          ),
          '',
        ]
      : ['No LiD question answered wrong yet.', '']),
    ...(lid.examsTotal
      ? [
          `Mock exams (${lid.examsTotal}${lid.examsTotal > lid.exams.length ? `, latest ${lid.exams.length} shown` : ''}) — ` +
            `pass marks ${LID_EXAM.passEinbuergerung}/${LID_EXAM.questions} for the Einbürgerungstest and ` +
            `${LID_EXAM.passOrientierungskurs}/${LID_EXAM.questions} for the Orientierungskurs test, ` +
            'two different tests. A mock is a simulation, never an official sheet.',
          '',
          '| Date | Score | Einbürgerung | Orientierungskurs | Timed out |',
          '| --- | ---: | --- | --- | --- |',
          ...lid.exams.map(
            (run) =>
              `| ${run.date} | ${run.correct}/${run.items} | ${run.passEinbuergerung ? 'pass' : 'fail'} | ` +
              `${run.passOrientierungskurs ? 'pass' : 'fail'} | ${run.timedOut ? 'yes' : 'no'} |`,
          ),
          '',
        ]
      : ['No mock exam taken yet.', '']),
  ];
}

function lapseReviewSection(
  rows: ProgressAudit['cards']['needingReview'],
  show: boolean,
): string[] {
  if (!show)
    return rows.length
      ? [
          `${rows.length} production card(s) at ${LAPSE_REVIEW_THRESHOLD}+ lapses — ` +
            '`--lapses` lists them.',
          '',
        ]
      : [];
  if (!rows.length) return [`No production card has reached ${LAPSE_REVIEW_THRESHOLD} lapses.`, ''];
  return [
    `${rows.length} production card(s) at ${LAPSE_REVIEW_THRESHOLD}+ lapses — the entry-review ` +
      'trigger. Low stability against high reps says the card is not consolidating; it does ' +
      'not say why. Read it as the cue to inspect the entry — its gloss against every rival ' +
      'German word in the corpus, then its forms and its context — and expect some cards to ' +
      'come back clean: the 2026-07-26 pass confirmed a gloss collision for five of nine and ' +
      'disconfirmed it for four, which were simply hard to produce and were left alone. ' +
      'Recognition lapses are a different question and stay in the direction table above.',
    '',
    '| Deck | Headword | Lapses | Reps | Stability (d) |',
    '| --- | --- | ---: | ---: | ---: |',
    ...rows.map(
      (row) =>
        `| ${md(row.deck)} | ${md(row.headword)} | ${row.lapses} | ` +
        `${row.reps} | ${row.stability === undefined ? '—' : row.stability.toFixed(1)} |`,
    ),
    '',
  ];
}

/** The one line the default report spends on them. */
function rejectionLine(report: UnreviewedRejections): string {
  return (
    `Unruled rejections outside the review queue${report.since ? ` since ${report.since}` : ''}: ` +
    `${report.byType.reduce((sum, row) => sum + row.distinct, 0)} distinct answer(s) — ` +
    `${report.byType.map((row) => `${row.type} ${row.distinct}`).join(', ')}; ` +
    `${report.acceptedToday} more accepted by today's grader. \`--rejections\` lists them.`
  );
}

/** What the learner had on screen, or heard, before answering, and the key it was graded with. */
function rejectionTask(item: CatalogItem): string[] {
  const forms = (accepted: readonly string[]) => accepted.map(md).join(' / ');
  const accepted = `Accepted: ${item.accept?.length ? forms(item.accept) : '—'}`;
  const instruction = halfLines('Instruction', item.instruction);
  switch (item.type) {
    case 'cloze':
      return [
        ...instruction,
        `Text: ${md(
          parseCloze(item.text ?? '')
            .map((part) => (part.type === 'text' ? part.value : '___'))
            .join(''),
        )}`,
        ...halfLines('Translation', item.translation),
        ...clozeGaps(item.text ?? '').map((answers, gap) => `Gap ${gap + 1}: ${forms(answers)}`),
      ];
    case 'table':
      return [
        ...instruction,
        ...(item.title ? [`Title: ${md(item.title)}`] : []),
        `Columns: ${forms(item.columns ?? [])}`,
        // Asked cells are bold, with every authored form; the others were filled in on the page.
        ...(item.rows ?? []).map(
          (row) =>
            `Row ${md(row.label)}: ` +
            row.cells
              .map((cell) =>
                cell.given
                  ? md(cell.answer)
                  : `**${forms([cell.answer, ...(cell.accept ?? [])])}**`,
              )
              .join(' · '),
        ),
      ];
    case 'listen':
      return [...instruction, 'Prompt: the answer, spoken', `Answer: ${md(item.text)}`, accepted];
    default:
      return [
        ...instruction,
        ...promptLines(promptHalves(item)),
        `Answer: ${md(item.answer)}`,
        accepted,
      ];
  }
}

function rejectionRow(row: UnreviewedRejection, item: CatalogItem): string {
  const logged = row.loggedParts
    ? `; ${row.loggedParts.correct} of ${row.loggedParts.total} parts were right when logged`
    : '';
  const failed = row.failedParts
    ? row.failedParts
        .map(({ part, given, expected }) => `${part}: ${given} (key: ${expected.join(' / ')})`)
        .join('; ')
    : item.type === 'cloze' || item.type === 'table'
      ? `unknown${logged}`
      : '—';
  const now = `the item is now at revision ${item.revision ?? 1}`;
  const revision = !row.oldRevisions.length
    ? '—'
    : row.regraded
      ? `also given to revision ${row.oldRevisions.join(', ')}; ${now}`
      : `**changed**: answered revision ${row.oldRevisions.join(', ')}, ${now}; not regraded`;
  return `| ${md(row.given)} | ${row.count} | ${row.latestAt} | ${md(failed)} | ${revision} |`;
}

/** The full list, printed only behind `--rejections`: like the lapse rows, it is a work-list. */
function rejectionSection(report: UnreviewedRejections): string[] {
  if (!report.items) return [];
  return [
    '## Rejected answers outside the review queue',
    '',
    'Every distinct typed answer that was rejected, has no ruling in `data/grading-decisions.yaml` ' +
      'and is not in the queue above, newest first. Most are real errors; being listed says only ' +
      'that nobody has looked. Pretests and unverified evidence are left out' +
      (report.since ? `, as is every attempt before ${report.since}.` : '.'),
    '',
    '| Type | Distinct answers | Attempts |',
    '| --- | ---: | ---: |',
    ...report.byType.map((row) => `| ${row.type} | ${row.distinct} | ${row.attempts} |`),
    '',
    `Not listed: ${report.acceptedToday} distinct answer(s) today's grader accepts, and ` +
      `${report.unresolved} attempt(s) whose item no longer exists.`,
    '',
    ...report.items.flatMap(({ ref, item, rejected }) => [
      `### \`${ref}\` — ${item.type}`,
      '',
      ...rejectionTask(item),
      `Focus / key tokens: ${md(item.focus ?? '—')} / ` +
        `${(item.key_tokens ?? []).map(md).join(', ') || '—'}`,
      '',
      '| Rejected answer | Count | Latest | Failed part | Revision |',
      '| --- | ---: | --- | --- | --- |',
      ...rejected.map((row) => rejectionRow(row, item)),
      '',
    ]),
  ];
}

/** Formen cards apart from vocabulary: they are card evidence of a different skill (ADR 0029). */
function formenSection(formen: FormenSummary): string[] {
  if (!formen.graded) return ['Formen cards: none graded yet.', ''];
  return [
    `Formen cards: ${formen.graded} graded, ${formen.lapses} lapses across ` +
      `${formen.withLapses} cards — noun plurals ${formen.nouns.cards} (${formen.nouns.lapses} ` +
      `lapses), verb forms ${formen.verbs.cards} (${formen.verbs.lapses} lapses).`,
    '',
    ...(formen.topLapsed.length
      ? [
          `| Formen lapses (top ${DEFAULT_LIMIT}) | Deck | Lapses | Reps |`,
          '| --- | --- | ---: | ---: |',
          ...formen.topLapsed.map(
            (row) => `| ${md(row.headword)} | ${md(row.deck)} | ${row.lapses} | ${row.reps} |`,
          ),
          '',
        ]
      : []),
  ];
}

/** Muster cards per kind, beside the Formen block (ADR 0029). */
function musterSection(muster: MusterSummary): string[] {
  if (!muster.graded) return ['Muster cards: none graded yet.', ''];
  return [
    `Muster cards: ${muster.graded} graded — ` +
      muster.byKind
        .map(
          (row) => `${row.kind} ${row.cards} (${row.lapses} lapses across ${row.withLapses} cards)`,
        )
        .join(', ') +
      '.',
    '',
    ...(muster.topLapsed.length
      ? [
          `| Muster lapses (top ${DEFAULT_LIMIT}) | Kind | Deck | Lapses | Reps |`,
          '| --- | --- | --- | ---: | ---: |',
          ...muster.topLapsed.map(
            (row) =>
              `| ${md(row.entry)} | ${row.kind} | ${md(row.deck)} | ${row.lapses} | ${row.reps} |`,
          ),
          '',
        ]
      : []),
  ];
}

export function renderMarkdown(audit: ProgressAudit, showLapses = false): string {
  const out: string[] = [
    '# Progress audit',
    '',
    `Snapshot: \`${md(audit.snapshot.path)}\` · v${audit.snapshot.version} · ${audit.snapshot.exportedAt}`,
    audit.snapshot.stale
      ? `Warning: snapshot is ${audit.snapshot.ageDays} days old; current weaknesses may be stale.`
      : `Snapshot age: ${audit.snapshot.ageDays} day(s).`,
    '',
    `Engagement: ${audit.counts.attempts} attempts, ${audit.counts.sessions} sessions, ` +
      `${audit.counts.readings} reading-question attempts, ${audit.counts.topics} touched topics.`,
    `${audit.counts.gradingReviewExcluded} rejected production attempt(s) are withheld from ` +
      'focus signals (ruled accept/constrain, or awaiting linguistic review).',
    `Grading rulings: ${audit.gradingDecisions.ruled} rendering(s) ruled; ` +
      `${audit.gradingDecisions.undecided} awaiting linguistic review` +
      (audit.gradingDecisions.orphaned
        ? `; ${audit.gradingDecisions.orphaned} ruling(s) match no logged rendering (orphaned).`
        : '.'),
    rejectionLine(audit.unreviewedRejections),
    `Revision metadata: ${audit.counts.revisionKnown}/${audit.counts.attempts} attempts known; ` +
      `${audit.counts.revisionMismatch} known mismatch(es) preserved without regrading.`,
    `Open writing: ${audit.counts.writingRevisions} structured revision(s), ` +
      `${audit.counts.writingChanged} changed between drafts.`,
    '',
    '## Attempts by item type',
    '',
    ...performanceTable(audit.byItemType),
    '',
    '## Attempts by actual response mode',
    '',
    ...performanceTable(audit.byResponseMode),
    '',
    '## Attempts by topic — top 10 by concentration',
    '',
    ...performanceTable(audit.byTopic),
    '',
    '## Current A2 two-unit cycles',
    '',
    ...performanceTable(audit.byCycle),
    '',
    '## Delayed and card evidence',
    '',
    `Delayed repeats (≥2 days): ${audit.delayed.correct}/${audit.delayed.attempts} logged correct.`,
    `Novel probes: ${audit.delayed.probes.loggedCorrect}/${audit.delayed.probes.attempts} ` +
      `historically logged correct; ${audit.delayed.probes.currentCorrect} correct under the current ` +
      `contract; ${audit.delayed.probes.focusRetained} retained the target but missed elsewhere; ` +
      `${audit.delayed.probes.focusFailed} failed the target` +
      `${audit.delayed.probes.focusUnknown ? `; ${audit.delayed.probes.focusUnknown} remained unknown` : ''}.`,
    // Reported bare, not against MAX_PROBES_PER_SESSION: that cap is per *session* and this
    // count is per *day*, and a day may hold several sessions. Printing "4/3" made a normal
    // day look like a violated invariant.
    `Probe workload: ${audit.delayed.probes.dueNow} due now; ${audit.delayed.probes.overdue} ` +
      `overdue (max ${audit.delayed.probes.maxOverdueDays} day(s)); peak taken in one day: ` +
      `${audit.delayed.probes.maxTakenInOneDay}.`,
    // Overdue probes are valid data — the elapsed interval is what gets reported. The
    // drift of this distribution from the nominal schedule is the catch-up pacing signal.
    `Actual probe intervals (nominal ${PROBE_INTERVALS_DAYS.join('/')}): ` +
      (audit.delayed.probes.actualIntervals.length
        ? audit.delayed.probes.actualIntervals
            .map((row) => `${row.days}d ×${row.count}`)
            .join(' · ')
        : 'none taken yet') +
      '.',
    `Session workload: ${audit.sessionWorkload.averageReviewed.toFixed(1)} cards reviewed and ` +
      `${audit.sessionWorkload.averageTrained.toFixed(1)} training items on average across ` +
      `${audit.sessionWorkload.sessions} session(s).`,
    `Vocabulary cards: ${audit.cards.graded} graded, ${audit.cards.lapses} lapses across ` +
      `${audit.cards.withLapses} cards.`,
    '',
    '| Direction | Cards | Lapses |',
    '| --- | ---: | ---: |',
    ...audit.cards.byDirection.map(
      (row) => `| ${md(row.direction)} | ${row.cards} | ${row.lapses} |`,
    ),
    '',
    '| Deck (top 10 by lapses) | Cards | Lapses |',
    '| --- | ---: | ---: |',
    ...audit.cards.byDeck.map((row) => `| ${md(row.deck)} | ${row.cards} | ${row.lapses} |`),
    '',
    ...lapseReviewSection(audit.cards.needingReview, showLapses),
    ...formenSection(audit.formen),
    ...musterSection(audit.muster),
    ...retentionSection(audit.delayed.probes.byCompetence),
    ...readabilitySection(
      audit.delayed.probes.byReadability,
      audit.delayed.probes.projectTo,
      PROBE_INTERVALS_DAYS,
    ),
    '## Grading-review queue — needs linguistic review',
    '',
  ];
  if (!audit.gradingCandidates.length) out.push('No conservative grading candidates found.', '');
  for (const candidate of audit.gradingCandidates) {
    out.push(
      `### \`${candidate.ref}\``,
      '',
      ...promptLines(candidate.prompts),
      `Answer: ${md(candidate.answer)}`,
      `Accepted: ${candidate.accept.length ? candidate.accept.map(md).join(' / ') : '—'}`,
      `Focus / key tokens: ${md(candidate.focus ?? '—')} / ` +
        `${candidate.keyTokens.map(md).join(', ') || '—'}`,
      '',
      '| Rejected rendering | Count | Latest | Why queued |',
      '| --- | ---: | --- | --- |',
      ...candidate.rejected.map(
        (row) =>
          `| ${md(row.given)} | ${row.count} | ${row.latestAt} | ` +
          `${row.reasons.map(md).join('; ')} |`,
      ),
      '',
    );
  }
  out.push(...rejectionSection(audit.unreviewedRejections));
  out.push(
    '## Focus signals',
    '',
    'Persistent requires attributed errors across ≥2 distinct items plus a recent or probe error. ' +
      'Queued grading candidates are excluded; historical signals are not drill recommendations.',
    '',
    '| Focus | Status | Wrong / attempts | Recent | Items | Probe | Recovery after last error |',
    '| --- | --- | ---: | ---: | ---: | ---: | --- |',
    ...audit.focusSignals.map(
      (row) =>
        `| ${md(row.focus)} | ${row.status} | ${row.wrong}/${row.attempts} | ${row.recentWrong} | ` +
        `${row.distinctWrongItems} | ${row.probeWrong} | ${row.recovered ? 'yes' : 'no'} |`,
    ),
    '',
  );
  const feedback = Object.values(audit.feedback ?? {}).sort((a, b) => b.ts - a.ts);
  out.push('## Optional-content feedback', '');
  if (!feedback.length) out.push('No optional-artifact feedback logged yet.', '');
  else
    out.push(
      '| Artifact | Difficulty | Useful | Wants more |',
      '| --- | --- | --- | --- |',
      ...feedback.map(
        (entry) =>
          `| ${md(entry.artifactId)} | ${md(entry.difficulty ?? '—')} | ${entry.useful === undefined ? '—' : entry.useful ? 'yes' : 'no'} | ${entry.wantsMore === undefined ? '—' : entry.wantsMore ? 'yes' : 'no'} |`,
      ),
      '',
    );
  out.push(...lidSection(audit.lid));
  if (audit.detail) {
    out.push(`## Item detail — \`${audit.detail.ref}\``, '');
    if (audit.detail.item) {
      out.push(
        ...promptLines(promptHalves(audit.detail.item)),
        `Answer: ${md(audit.detail.item.answer ?? '—')}`,
        `Accepted: ${(audit.detail.item.accept ?? []).map(md).join(' / ') || '—'}`,
        '',
      );
    } else out.push('No matching authored exercise item was found.', '');
    out.push(
      '| Time | Result | Given | Logged focus |',
      '| --- | --- | --- | --- |',
      ...audit.detail.attempts.map(
        (attempt) =>
          `| ${iso(attempt.ts)} | ${attempt.correct ? 'correct' : 'wrong'} | ${md(attempt.given)} | ` +
          `${md(attempt.focus ?? '—')} |`,
      ),
      '',
    );
  }
  return out.join('\n').trimEnd() + '\n';
}

interface CliArgs {
  profile?: string;
  snapshot?: string;
  item?: string;
  project?: string;
  json: boolean;
  lapses: boolean;
  rejections: boolean;
  since?: string;
  pull: boolean;
}

function cliArgs(argv: string[]): CliArgs {
  const value = (flag: string) => {
    const index = argv.indexOf(flag);
    if (index === -1) return undefined;
    const found = argv[index + 1];
    if (!found || found.startsWith('--')) throw new Error(`${flag} requires a value.`);
    return found;
  };
  return {
    profile: value('--profile'),
    snapshot: value('--snapshot'),
    item: value('--item'),
    project: value('--project'),
    json: argv.includes('--json'),
    lapses: argv.includes('--lapses'),
    rejections: argv.includes('--rejections'),
    since: value('--since'),
    pull: argv.includes('--pull'),
  };
}

/**
 * `--pull` fetches before it reads.
 *
 * The audit reads a file on disk, so its answer is only ever as fresh as the last
 * `progress:pull` — and a stale snapshot does not look stale, it looks like an audit:
 * every table renders, and the weak-focus rows are simply last week's. Spawning the
 * pull script rather than importing it keeps the R2 credentials, the refuse-to-shrink
 * rule and the `source setenv.sh` guidance in the one file that owns them
 * (scripts/progress-pull.ts), and its non-zero exit stops the audit here instead of
 * letting it report an old day as today.
 */
function pullFirst(profile: string | undefined): void {
  if (!profile)
    throw new Error('--pull needs --profile <slug>; --snapshot names a file, not a cloud account.');
  // `process.execPath` is the Bun binary already running this file — no PATH lookup,
  // no shell; stdio is inherited so the pull's own guidance reaches the terminal.
  const result = spawnSync(
    process.execPath,
    [join(import.meta.dirname, 'progress-pull.ts'), '--profile', profile],
    {
      stdio: 'inherit',
    },
  );
  if (result.status !== 0)
    throw new Error(
      `progress:pull exited ${result.status ?? 'without a status'} — auditing a snapshot it could not refresh would report stale evidence as current.`,
    );
}

/**
 * `--project` or `--since` date → epoch ms at `time` that day (UTC), rejecting a date that does
 * not exist.
 *
 * `Date.parse` alone is not enough, and the failure is silent rather than loud:
 * `2026-02-30T23:59:59Z` does not throw, it **rolls over** to 2026-03-02, and
 * `2026-02-29` in a non-leap year rolls to 2026-03-01 (measured, not assumed — the ISO
 * branch of the spec should return NaN, but V8's fallback parser normalizes instead). The
 * readability section is a projection *to a named date* and the rejection list starts *at* one,
 * so a typo would publish figures for a date nobody asked about.
 *
 * The round-trip is the check: reformat what was parsed and require it to equal the input.
 */
function parseDate(flag: string, value: string, time: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Invalid ${flag} "${value}"; expected YYYY-MM-DD`);
  const ts = Date.parse(`${value}T${time}Z`);
  if (!Number.isFinite(ts)) throw new Error(`Invalid ${flag} "${value}"; expected YYYY-MM-DD`);
  if (iso(ts).slice(0, 10) !== value)
    throw new Error(
      `Invalid ${flag} "${value}": no such date (it would roll over to ${iso(ts).slice(0, 10)})`,
    );
  return ts;
}

export function run(argv = process.argv.slice(2), root = process.cwd()): string {
  const args = cliArgs(argv);
  // Alone it would change the default report's count while every other figure ignored it.
  if (args.since !== undefined && !args.rejections)
    throw new Error('--since bounds the --rejections list; pass both.');
  const snapshotPath = resolveSnapshotPath(root, args.profile, args.snapshot);
  const snapshot = readSnapshot(snapshotPath);
  const projectTo =
    args.project === undefined ? undefined : parseDate('--project', args.project, '23:59:59');
  const audit = buildAudit(snapshot, {
    snapshotPath: relative(root, snapshotPath) || snapshotPath,
    catalog: loadExerciseCatalog(root),
    decisions: loadGradingDecisions(root),
    // Read only when needed: a snapshot without LiD answers must not depend on the bank existing.
    ...(snapshot.lid?.answers.length ? { lid: loadLidAuditContext(root) } : {}),
    itemRef: args.item,
    musterKinds: loadMusterKinds(root),
    projectTo,
    rejections: args.rejections
      ? {
          since:
            args.since === undefined ? undefined : parseDate('--since', args.since, '00:00:00'),
        }
      : undefined,
  });
  return args.json ? `${JSON.stringify(audit, null, 2)}\n` : renderMarkdown(audit, args.lapses);
}

if (import.meta.main) {
  try {
    const argv = process.argv.slice(2);
    const args = cliArgs(argv);
    if (args.pull) pullFirst(args.profile);
    process.stdout.write(run(argv));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
