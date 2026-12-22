/** Server-side helpers over the content collections (usable in .astro files only). */
import { getCollection } from 'astro:content';
import {
  buildDeck,
  buildMusterDeck,
  mergeLexicalContexts,
  wordFieldContexts,
  wortnetzContexts,
  type CardDef,
} from './srs';
import { REFERENZ_GROUPS } from './referenz-pages';
import type { SearchIndex } from './search';
import { buildSearchIndex } from './search-index';
import { topicPath, withBase } from './url';
import type { CheckpointItemRef } from './checkpoint';
import type { ExerciseSet, Level } from '@da/schema';
import { shownHeadwordIndex } from '@da/schema/headword';
import type { TopicNode } from './mastery';
import type { LevelDoor } from './level-gate';
import type { TrainingSet } from './training';
import { getCurriculum } from '@da/content/curriculum';
import { loadLidBank, loadLidLessons, loadLidNotes, loadLidTopics } from '@da/content/lid';
import { focusIntroducedBy } from '@da/content/focus-tags';
import { loadGrammarInventory } from '@da/content/grammar-coverage';
import { contentGraph } from '@da/content/graph';
import { repoRoot } from '@da/content/repo-root';
import { topicReviewStates } from '@da/content/review-ledger';
import type { LidCatalogue, LidEntry, LidLessonView } from '../components/lid/shared';
import type { RecordingScript } from './audio';

let reviewedTopics: Set<string> | undefined;

/**
 * Whether a topic is reviewed: every file it owns read and accepted by its editor at the bytes
 * being built, per `data/review-ledger.yaml` (ADR 0014). Read once per build.
 */
export function isTopicReviewed(id: string): boolean {
  if (!reviewedTopics) {
    const root = repoRoot();
    reviewedTopics = new Set(
      [...topicReviewStates(root, contentGraph(root)).values()]
        .filter((review) => review.reviewed)
        .map((review) => review.topic),
    );
  }
  return reviewedTopics.has(id);
}

/**
 * The script of a task set's `recording` (ADR 0016), as `ExerciseSet` and mixed training play it:
 * the recording's id and its transcript. Undefined for a set without one. A recording that does
 * not resolve is a build error — `bun run validate` already refuses it (`taskSetProblems`).
 */
export async function getSetRecording(
  set: Pick<ExerciseSet, 'recording'>,
): Promise<RecordingScript | undefined> {
  if (!set.recording) return undefined;
  const recordings = await getCollection('listening');
  const record = recordings.find((entry) => entry.data.id === set.recording);
  if (!record) throw new Error(`recording "${set.recording}" not found in content/listening`);
  return {
    id: record.data.id,
    turns: record.data.transcript.map(({ speaker, text }) => ({ speaker, text })),
  };
}

/**
 * Every exercise set, flattened with its owning topic's metadata — the one assembly behind the
 * session pages' shared sets file (src/lib/corpus-payload.ts). A set naming a topic the curriculum
 * does not have is a build error: `elements:` is closed, so validation already refuses it.
 */
export async function getTrainingSets(): Promise<TrainingSet[]> {
  const [exercises, documents] = await Promise.all([
    getCollection('exercises'),
    getCollection('documents'),
  ]);
  const topicById = new Map(getCurriculum().nodes.map((t) => [t.id, t]));
  const documentById = new Map(documents.map((document) => [document.id, document.data]));
  return Promise.all(
    exercises.map(async (e) => {
      const recording = await getSetRecording(e.data);
      const base = {
        setId: e.id,
        role: e.data.role,
        arming: e.data.arming,
        items: e.data.items,
        document: e.data.stimulus ? documentById.get(e.data.stimulus) : undefined,
        title: e.data.title,
        ...(recording ? { recording } : {}),
        // Kept in the payload so old attempts resolve; never served (`isServed`, src/lib/training.ts).
        ...(e.data.retired ? { retired: true as const } : {}),
      };
      // A level-owned set names no topic; its level is its directory (ADR 0014).
      if (!e.data.topic)
        return {
          ...base,
          title_de: e.data.title_de ?? e.data.title?.de ?? e.id,
          level: e.id.split('/')[0]!.toUpperCase() as Level,
        };
      const topic = topicById.get(e.data.topic);
      if (!topic)
        throw new Error(`exercise set "${e.id}" references unknown topic "${e.data.topic}"`);
      return {
        ...base,
        topicId: topic.id,
        title_de: topic.title_de,
        level: topic.level,
      };
    }),
  );
}

/**
 * The learner-facing view of every topic, from the manifests.
 *
 * `primaryPractice` used to be re-derived here as "the first `role: practice` set in `exercises:`",
 * which made reordering a topic's page a silent change to what advances the recommended path. The manifest
 * declares it; this only has to look up the item ids.
 */
export async function getTopicNodes(): Promise<TopicNode[]> {
  const exercises = await getCollection('exercises');
  const exerciseById = new Map(exercises.map((exercise) => [exercise.id, exercise.data]));
  return getCurriculum().nodes.map((t) => {
    const primary = t.elements.primary_practice;
    const primarySet = primary ? exerciseById.get(primary) : undefined;
    return {
      id: t.id,
      path: withBase(topicPath(t)),
      level: t.level,
      kind: t.kind,
      title_de: t.title_de,
      title_en: t.title_en,
      title_ru: t.title_ru,
      title_uk: t.title_uk,
      prerequisites: t.prerequisites,
      exerciseSets: t.elements.exercises,
      vocabIds: t.elements.vocab,
      readingIds: t.elements.reading,
      pretestId: t.elements.pretest,
      primaryPractice:
        primary && primarySet
          ? { setId: primary, itemIds: primarySet.items.map((item) => item.id) }
          : undefined,
    };
  });
}

export async function getAllCards(): Promise<CardDef[]> {
  const [vocab, fields, networks] = await Promise.all([
    getCollection('vocab'),
    getCollection('wortfelder'),
    getCollection('wortnetze'),
  ]);
  const contexts = mergeLexicalContexts(
    wordFieldContexts(fields.map((field) => field.data)),
    wortnetzContexts(
      networks.map((network) => network.data),
      shownHeadwordIndex(vocab.map((v) => v.data)),
    ),
  );
  return vocab.flatMap((v) => buildDeck(v.data.id, v.data.entries, contexts));
}

/**
 * Every Muster card (content/muster/), one per entry. Kept apart from `getAllCards` on purpose:
 * that list feeds vocabulary surfaces (deck summaries, due badges, the progress page), and a
 * Muster deck is not a vocabulary deck. Only the session corpus and the pattern counts of Karten
 * and Heute (`patternWordsOf`, src/lib/karten.ts) join the two, where `planReview` sorts cards by
 * family.
 */
export async function getMusterCards(): Promise<CardDef[]> {
  const decks = await getCollection('muster');
  return decks
    .sort((a, b) => a.data.id.localeCompare(b.data.id))
    .flatMap((deck) => buildMusterDeck(deck.data));
}

/** The reference page that prints a Muster deck; Umformungen have none. */
const MUSTER_PAGE: Partial<Record<string, string>> = {
  rektion: '/referenz/rektion',
  redemittel: '/referenz/redemittel',
  kollokation: '/referenz/kollokationen',
};

/** What the course search finds (src/lib/search-index.ts), over the collections the pages render. */
export async function getSearchIndex(): Promise<SearchIndex> {
  const [readings, discovery, vocab, muster] = await Promise.all([
    getCollection('reading'),
    getCollection('discovery', ({ data }) => data.status === 'reviewed'),
    getCollection('vocab'),
    getCollection('muster'),
  ]);
  return buildSearchIndex({
    topics: getCurriculum().nodes,
    grammar: loadGrammarInventory(),
    focusOwner: focusIntroducedBy,
    readings: readings.map(({ id, data }) => ({ id, ...data })),
    discovery: discovery.map(({ id, data }) => ({ ...data, id })),
    pages: REFERENZ_GROUPS.flatMap((group) => group.cards),
    patterns: muster.flatMap(({ data }) => {
      const href = MUSTER_PAGE[data.kind];
      return href ? [{ href, entries: data.entries }] : [];
    }),
    decks: vocab.map(({ data }) => data),
  });
}

/**
 * Every level checkpoint, reduced to what the level gate reads (src/lib/level-gate.ts): covering
 * one opens the next level for the daily session. Small on purpose — item ids only.
 */
export async function getLevelDoors(): Promise<LevelDoor[]> {
  return (await getCheckpoints()).map(({ setId, level, items }) => ({
    setId,
    level,
    items: items.map(({ id }) => ({ id })),
  }));
}

/** deck id → CEFR level, for level-gating decks no topic owns (see src/lib/decks.ts). */
export async function getDeckLevels(): Promise<Record<string, string>> {
  const vocab = await getCollection('vocab');
  return Object.fromEntries(vocab.map((v) => [v.data.id, v.data.level]));
}

/**
 * A whole-level assessment set that owns its own route — a checkpoint or a placement
 * test. Both are discovered the same way and every page that surfaces one needs this.
 */
export interface LevelSetDescriptor {
  /** exercise path-id, e.g. `a1/checkpoint-a1` — attempts are keyed by it */
  setId: string;
  /** CEFR level the set covers, derived from the set's directory */
  level: string;
  /** the route param — the lowercased level */
  slug: string;
  path: string;
  title: string;
  items: CheckpointItemRef[];
  /** the set's own bilingual title (rendered by ExerciseSet) */
  set: ExerciseSet;
}

/** A cumulative level checkpoint. */
export type CheckpointDescriptor = LevelSetDescriptor;
/** A level entry test: pass a topic here and it never enters the recommended path. */
export type PlacementDescriptor = LevelSetDescriptor;

/**
 * Every set of one whole-level `role`, in level order.
 *
 * These roles are **data, not wiring**: the level comes from the set's directory
 * (`content/exercises/a2/…` → A2), and every surface that shows one iterates the list.
 * Shipping the B1 checkpoint or the B1 placement test is therefore one new YAML file
 * and no code. `bun run validate` enforces one set per level per role (they would
 * share a route); the directory is the level that owns the set (ADR 0014).
 */
async function levelSets(
  role: 'checkpoint' | 'placement',
  route: string,
  title: (level: string) => string,
): Promise<LevelSetDescriptor[]> {
  const exercises = await getCollection('exercises');
  return exercises
    .filter((entry) => entry.data.role === role && !entry.data.retired)
    .map((entry) => {
      const slug = entry.id.split('/')[0]!;
      const level = slug.toUpperCase();
      return {
        setId: entry.id,
        level,
        slug,
        path: withBase(`/${route}/${slug}`),
        title: title(level),
        items: entry.data.items.map((item) => ({
          id: item.id,
          type: item.type,
          outcomes: item.outcomes,
        })),
        set: entry.data,
      };
    })
    .sort((a, b) => a.level.localeCompare(b.level));
}

/** Every `role: checkpoint` set — the /checkpoint/[level] route, Heute, Themen, Fortschritt. */
export function getCheckpoints(): Promise<CheckpointDescriptor[]> {
  return levelSets('checkpoint', 'checkpoint', (level) => `Checkpoint ${level}`);
}

/** Every `role: placement` set — the /einstufung/[level] route and the FirstSteps entry link. */
export function getPlacements(): Promise<PlacementDescriptor[]> {
  return levelSets('placement', 'einstufung', (level) => `Einstufungstest ${level}`);
}

/**
 * The Leben-in-Deutschland bank joined with the course's notes, for the /pruefung/leben pages (ADR 0009).
 *
 * Scope is the general questions plus the learner's state (`bank.states[0]`) — the 33 a real
 * test draws from. Order is TEACHING order, the order `planLidPractice` deals new questions in:
 * topics.yaml's module order, then its topic order, then the official number within a topic.
 * `bun run validate` guarantees every question sits in exactly one topic, so nothing is dropped.
 *
 * Lessons (`content/lid/lessons/`) are joined here too: each question learns the lesson that
 * teaches its topic, and each lesson its questions in teaching order. A topic belongs to at most
 * one lesson (validated), so the join is a function, never a choice.
 */
export function getLidCatalogue(): LidCatalogue {
  const bank = loadLidBank();
  const topics = loadLidTopics();
  const notes = new Map(loadLidNotes().map((note) => [note.id, note]));
  const lessonFiles = loadLidLessons();
  const lessonOf = new Map(
    lessonFiles.flatMap((lesson) =>
      lesson.topics.map((topic) => [topic, { id: lesson.id, title: lesson.title_de }] as const),
    ),
  );
  const state = bank.states[0]!;
  const inScope = bank.questions.filter((q) => q.scope === 'general' || q.stateCode === state);

  const byTopic = new Map<string, LidEntry[]>();
  const modules = topics.modules.map((m) => ({
    id: m.id,
    title: m.title_de,
    topics: m.topics.map((topic) => {
      const entries: LidEntry[] = [];
      byTopic.set(topic.id, entries);
      return { id: topic.id, title: topic.title_de, ids: [] as string[] };
    }),
  }));
  const topicInfo = new Map(
    topics.modules.flatMap((m) =>
      m.topics.map((topic) => [topic.id, { module: m.id, title: topic.title_de }] as const),
    ),
  );
  for (const question of inScope) {
    const note = notes.get(question.id);
    const info = note ? topicInfo.get(note.topic) : undefined;
    if (!note || !info)
      throw new Error(`LiD: ${question.id} belongs to no topic (run bun run validate)`);
    // A note that only places its question carries nothing to show — leave it out of the payload.
    const said = !!(note.rationale_de || note.source || note.question || note.terms?.length);
    const lesson = lessonOf.get(note.topic);
    byTopic.get(note.topic)!.push({
      question,
      topic: note.topic,
      topicTitle: info.title,
      module: info.module,
      ...(lesson && { lesson }),
      ...(said && {
        note: {
          status: note.status,
          ...(note.rationale_de ? { rationale_de: note.rationale_de } : {}),
          ...(note.source ? { source: note.source } : {}),
          ...(note.question && note.options
            ? { question: note.question, options: note.options }
            : {}),
          ...(note.terms?.length ? { terms: note.terms } : {}),
        },
      }),
    });
  }

  const entries: LidEntry[] = [];
  for (const m of modules)
    for (const topic of m.topics) {
      const own = byTopic
        .get(topic.id)!
        .sort((a, b) => a.question.officialNumber - b.question.officialNumber);
      topic.ids = own.map((entry) => entry.question.id);
      entries.push(...own);
    }
  const lessons: LidLessonView[] = lessonFiles.map((lesson) => {
    const own = new Set(lesson.topics);
    return {
      id: lesson.id,
      title: lesson.title_de,
      order: lesson.order,
      summary: lesson.summary_de,
      status: lesson.status,
      topics: lesson.topics,
      ids: entries.filter((entry) => own.has(entry.topic)).map((entry) => entry.question.id),
    };
  });
  return {
    source: bank.source,
    bankVersion: bank.dataset.version,
    state,
    modules,
    entries,
    lessons,
  };
}
