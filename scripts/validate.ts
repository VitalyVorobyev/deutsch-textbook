/**
 * Content validation beyond Astro's schema check. Run with: bun run validate
 *
 * Checks: schema conformance, id/filename/level consistency, reference resolution
 * (prerequisites, vocab, exercises, reading, pretest), exercise answer-key sanity,
 * reading gloss markup, prerequisite cycles, atlas.yaml consistency with topic
 * frontmatter, and language discipline (letter-set purity and uk/de parity —
 * packages/schema/src/langcheck.ts).
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve, sep } from 'node:path';
import YAML from 'yaml';
import { z } from 'zod';
import { reflexivityDeclared } from '@da/schema/headword';
import {
  atlasSchema,
  isLevelOwnedRole,
  exerciseSetSchema,
  readingSchema,
  topicManifestSchema,
  vocabFileSchema,
  musterFileSchema,
  visualDocumentSchema,
  wordFieldSchema,
  wortnetzSchema,
  discoverySchema,
  referenceDataSchema,
  listeningArtifactSchema,
  listeningCueProblems,
  listeningPlanSchema,
  listeningAudioPath,
  type ReferenceData,
  type Level,
  type Discovery,
  type ExerciseSet,
  type Reading,
  type TopicManifest,
  type VocabEntry,
  type VocabFile,
  type MusterFile,
  type VisualDocument,
  type WordField,
  type Wortnetz,
  type ListeningArtifact,
  type ListeningPlan,
  LEVELS,
  CEFR_LEVELS,
  PRODUCTION_TYPES,
} from '@da/schema';
import {
  GRAMMAR_STRANDS,
  type GrammarPoint,
  type GrammarTrack,
} from '@da/content/grammar-coverage';
import { entryRef, loadStructureSources } from '@da/content/structures';
import { loadAnchorSources } from '@da/content/anchors';
import { SHUFFLED_OPTION_TYPES, positionalReference } from '../src/lib/option-references';
import { clozeGaps, normalizeDictation, normalizeTranslation } from '@da/grading/cloze';
import { gradedTokenPositions } from '@da/grading/production';
import { cellAcceptProblems, continuationWord } from '../src/lib/table';
import { glossFieldParity, parseGlosses } from '@da/schema/gloss';
import {
  deParityProblems,
  hasDeExplanation,
  hasUkField,
  langFieldProblems,
  mdxLangProblems,
  ukParityProblems,
} from '@da/schema/langcheck';
import { proseShapeProblems } from '@da/content/prose-shape';
import { germanFirstTopicProblems, isGermanFirst } from '@da/content/german-first';
import { sieheProblems } from '@da/content/siehe';
import { goetheCoverage, hasManifest, MEASURED_LEVELS } from '@da/content/coverage';
import {
  checkGradingDecisions,
  GRADING_DECISIONS_FILE,
  loadGradingDecisions,
} from '@da/content/grading-decisions';
import { wortnetzCardRefProblems } from '../src/lib/wortnetze';
import { focusIntroducedBy } from '@da/content/focus-tags';
import { focusEvidenceProblems } from '@da/content/focus-evidence';
import { deklinationProblem, praepositionProblems } from '@da/content/muster-forms';
import { umformungNewWords, verbIndex } from '@da/content/umformung-overlap';
import {
  articledForm,
  gapOpensSentence,
  GERMAN_INPUT_KEYS,
  normalizeTyped,
} from '../src/lib/typing';
import { responseModeForItem } from '../src/lib/evidence';
import { authorshipProvenanceProblems } from '@da/content/authorship-provenance';
import { audioProvenanceProblems } from '@da/schema/audio-provenance';
import { idFromManifestPath, manifestFiles } from '@da/content/topics';
import { lidProblems } from '@da/content/lid';
import {
  currentItemSetId,
  ITEM_MOVES,
  itemMoveProblems,
  SET_ID_MIGRATION,
} from '../src/lib/set-id-migration';
import { reviewLedgerProblems } from '@da/content/review-ledger';
import { characterProblems } from '@da/content/characters';
import { queueProblems } from '@da/content/queue';
import { contentGraph } from '@da/content/graph';
import { isTaskSet, taskSetProblems } from '@da/content/task-sets';
import { exerciseStepProblems } from '@da/content/exercise-steps';
import { clozeCueProblems, verbLexicon } from '@da/content/cloze-cues';

// The compiled Redaktion validator runs beside the desktop sidecar, not inside the selected
// checkout. The environment override keeps the exact same gate reusable there; ordinary CLI and
// CI runs retain the repository-relative default.
const ROOT = process.env.DEUTSCH_ATLAS_ROOT
  ? resolve(process.env.DEUTSCH_ATLAS_ROOT)
  : join(import.meta.dirname, '..');
const CONTENT = join(ROOT, 'content');

const errors: string[] = [];
const warnings: string[] = [];

/** Share of a topic's practice items that may be mc/match/order (see the item-mix check). */
const MAX_SELECTION_PERCENT = 45;

// Both bars are tighter than the practice equivalents (⅓ and 45%) on purpose: a practice
// item the learner guesses costs one wrong answer, while a placement item they guess can
// retire a whole lesson.
const MAX_PLACEMENT_MC_PERCENT = 25;
const MAX_PLACEMENT_SELECTION_PERCENT = 40;

/** `order` items allowed in one set — it is scaffolding, and it saturates fast. */
const MAX_ORDER_PER_SET = 2;

/**
 * Connectors that render the same prompt equally well, so pinning one is a coin flip.
 *
 * «потому что» is exactly as ambiguous as "because": *denn* and *weil* both translate it,
 * and they differ only in the word order they demand. An item accepting one and rejecting
 * the other therefore grades which word the author had in mind — the same failure the cloze
 * determinacy rule already names, arriving through `translate` instead.
 *
 * The class hides behind curriculum order: `a2/arbeit-beruf` teaches *denn* and its article
 * says *weil* "comes later", so on its own page the task really is determinate. Mixed
 * training then serves the item stripped of that context, after *weil* has been taught, and
 * a learner who picks the harder construction and builds it correctly is marked wrong.
 *
 * Each group is a set of interchangeable members, never a list of near-synonyms, and a word
 * with a second sense does not belong in one at all:
 *
 *  - *da* — clause-initial *Da* is far more often "then/there" than causal;
 *  - *darum* — dropped after review, because it is also the pronominal adverb (*Darum geht
 *    es* = "that is what this is about"), where neither *deshalb* nor *deswegen* preserves
 *    the meaning and the rule would demand a rendering that is simply wrong;
 *  - *obwohl* / *trotzdem* — the prompt itself distinguishes them («хотя» vs «несмотря на
 *    это»), so there is nothing for the learner to guess.
 *
 * Widen it only on evidence of a real rejection, and only for a word with one sense.
 */
const INTERCHANGEABLE_CONNECTORS: readonly (readonly string[])[] = [
  ['denn', 'weil'],
  ['deshalb', 'deswegen'],
];

/** Clause-introducing position only: `um sechs Uhr` and `besser als` must not count. */
const introducesClause = (text: string, word: string) =>
  new RegExp(`(^|[,;.!?]\\s*)${word}\\b`, 'iu').test(text);

/**
 * Roles that own their own page and are deliberately in no topic's `exercises` list.
 *
 * Kept in one place because three separate checks have to agree about it — the
 * topic-backref check, the orphan-set warning and the cross-topic outcome rule. When
 * `placement` was added, missing any one of them was a hard failure on content that is
 * correct by design ("topic does not list this set", or an error on every item of a set
 * that spans twenty-two topics).
 */
const STANDALONE_ROLES = new Set<ExerciseSet['role']>([
  'checkpoint',
  'probe',
  'placement',
  'exam-practice',
]);

/**
 * Roles that assess a whole level and so may reference any topic's outcomes.
 *
 * Ordinary sets stay locked to their own topic's outcomes; these three are exactly the
 * ones whose job is to span the level.
 */
const CROSS_TOPIC_ROLES = STANDALONE_ROLES;

const fail = (file: string, msg: string) => errors.push(`${file}: ${msg}`);
const warn = (file: string, msg: string) => warnings.push(`${file}: ${msg}`);

function listFiles(dir: string, ext: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith(ext))
    .map((f) => join(dir, f));
}

function parseFrontmatter(src: string, file: string): unknown {
  const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/);
  if (!m) {
    fail(file, 'missing frontmatter block');
    return undefined;
  }
  try {
    return YAML.parse(m[1]!);
  } catch (e) {
    fail(file, `frontmatter YAML parse error: ${e instanceof Error ? e.message : e}`);
    return undefined;
  }
}

function validateWith<S extends z.ZodType>(
  schema: S,
  data: unknown,
  file: string,
): z.output<S> | undefined {
  const result = schema.safeParse(data);
  if (!result.success) {
    for (const issue of result.error.issues) {
      fail(file, `${issue.path.join('.') || '(root)'}: ${issue.message}`);
    }
    return undefined;
  }
  return result.data;
}

// Forward slashes on every platform, so a problem names the same file on Windows as elsewhere.
const rel = (f: string) => relative(ROOT, f).split(sep).join('/');

// ---------------------------------------------------------------------------
// Load everything
// ---------------------------------------------------------------------------

/**
 * A topic is its manifest plus its article. The manifest is the declaration — id, level, outcomes,
 * elements — and the article is prose with no frontmatter at all, so the three-way reconciliation
 * this block used to do (directory vs frontmatter vs atlas node) has nothing left to reconcile.
 * What remains is the two things a filename can still disagree with.
 */
const topics = new Map<
  string,
  { file: string; article: string; data: TopicManifest; body: string }
>();
for (const file of manifestFiles(ROOT)) {
  const raw = YAML.parse(readFileSync(file, 'utf8'));
  const data = validateWith(topicManifestSchema, raw, rel(file));
  if (!data) continue;

  const parts = relative(join(CONTENT, 'topics'), file).split(sep);
  const basename = idFromManifestPath(file);
  const levelDir = parts.length > 1 ? parts[0]! : '';
  if (data.id !== basename) fail(rel(file), `id "${data.id}" ≠ filename "${basename}"`);
  if (levelDir.toUpperCase() !== data.level)
    fail(rel(file), `level directory "${levelDir}" ≠ level "${data.level}"`);
  if (topics.has(data.id)) fail(rel(file), `duplicate topic id "${data.id}"`);

  const article = join(dirname(file), data.elements.article);
  if (!existsSync(article)) {
    fail(rel(file), `elements.article "${data.elements.article}" does not exist`);
    continue;
  }
  const body = readFileSync(article, 'utf8');
  // The article carries prose only. A leftover frontmatter block is a half-finished edit that
  // Astro's strict empty schema would reject at build time — say so here, where the message can
  // name the file it belongs to.
  if (/^---\r?\n/.test(body))
    fail(rel(article), 'article has a frontmatter block; it belongs in the manifest');
  topics.set(data.id, { file: rel(file), article: rel(article), data, body });
}

for (const problem of authorshipProvenanceProblems(
  ROOT,
  [...topics]
    .filter(([, topic]) => topic.data.level === 'B1' || topic.data.level === 'B2')
    .map(([id]) => id),
)) {
  errors.push(problem);
}

// The review ledger names only files that exist, one row each (ADR 0014).
for (const problem of reviewLedgerProblems(ROOT)) errors.push(problem);

// The recurring cast: records resolve, every speaker is known, a cast name is checked against
// its record, and a cast member's voice speaks nobody else (ADR 0016).
for (const problem of characterProblems(ROOT)) errors.push(problem);

// Every queue entry names a file, item, topic or kind that exists (ADR 0014); an item that moved
// to another set since it was filed is read where it lives now (ADR 0019).
for (const problem of queueProblems(ROOT, contentGraph(ROOT), currentItemSetId))
  errors.push(problem);

/**
 * Soft Lautschrift oracles. The hard rules (charset, stress, the ɡ/ʁ look-alike
 * traps, mark placement) live in `ipaProblems` in the schema, so `bun run build`
 * enforces them too; these are the heuristics that are useful but too fuzzy to
 * make a schema error.
 */
function checkIpa(where: string, e: VocabEntry): void {
  const at = `${where} → "${e.de}"`;
  if (!e.ipa) {
    // the schema requires ipa on everything but phrases; nudge the short ones
    if (e.pos === 'phrase' && e.de.split(/\s+/).length <= 3)
      warn(at, 'short phrase without ipa — worth transcribing');
    return;
  }
  // ä/ö/ü only; ß would false-positive on Fuß → ˈfuːs
  if (/[äöü]/i.test(e.de) && !/[ɛøœyʏ]/.test(e.ipa))
    warn(at, 'headword has an umlaut but its ipa has no front-rounded/ɛ vowel — check it');
  if (e.de.split(/\s+/).length !== e.ipa.split(/\s+/).length)
    warn(at, 'de and ipa disagree on word count');
}

// A reflexive verb's form fields must carry `sich`, because both consumers
// *compose* a claim out of them: the flashcard back (`deDetail` in
// src/lib/srs.ts) and the Stammformen reference page both render
// `hat ${partizip2}`. A bare participle there does not merely omit the
// pronoun — it teaches `hat gefreut`, and it collapses the minimal pairs the
// decks are built on (`treffen`/`sich treffen`, `anziehen`/`sich anziehen`
// otherwise print the same Perfekt). Reflexivity counts as declared when the
// headword carries `sich` or the valence leads with it; a verb whose valence
// offers both readings ("+ Akk / sich") is genuinely dual and stays bare.
// `reflexivityDeclared` is the same function that decides the learner sees
// `sich gewöhnen` for the key `gewöhnen`, so the two cannot disagree.
function checkReflexiveForms(where: string, e: VocabEntry): void {
  if (!reflexivityDeclared(e)) return;
  for (const [field, value] of [
    ['praesens_3sg', e.praesens_3sg],
    ['partizip2', e.partizip2],
  ] as const) {
    if (value && !/\bsich\b/.test(value))
      fail(
        `${where} → "${e.de}"`,
        `reflexive verb but ${field} "${value}" has no "sich" — the flashcard and Stammformen compose it into a form the learner is meant to produce`,
      );
  }
}

/**
 * A gloss must not print the answer it is asking for.
 *
 * `en`/`ru`/`uk` are the QUESTION side of the x-de production card, so a German
 * headword appearing there hands the learner the target and the card measures
 * copying instead of recall. Eight entries did exactly that — `gern` read
 * "gladly; (verb + gern) to like doing something" — and the learner, reasoning
 * that a prompt showing `gern` could not be asking for `gern`, typed `lieber`
 * (whose gloss carried the identical defect) and took a lapse for it.
 *
 * The rule is narrow on purpose, because the naive version is unusable: ~104
 * glosses legitimately contain their headword because the word IS the
 * translation (`Kiosk` → "kiosk", `Portion` → "portion, serving", `Post` →
 * "post office"). Those cost the learner German spelling and capitalisation and
 * must not be "fixed". What separates the eight defects from the 104 cognates is
 * *where* the word sits: every real leak put it in a metalinguistic aside — a
 * parenthetical ("(sich unterhalten)", "(in ein bisschen)") or an em-dash
 * restatement ("Abitur — the German school-leaving exam …") — while a cognate
 * gloss has it in the running text. Measured against the corpus both ways: this
 * rule flags 22 gloss fields before the fix and 0 after, with no cognate caught
 * in either direction.
 *
 * What it cannot see, stated rather than implied: a TRANSLITERATED headword in a
 * Cyrillic gloss ("абитур — выпускной экзамен …") is the same defect in a script
 * this test cannot match. That stays an authoring judgement.
 */
function checkGlossDoesNotLeakAnswer(where: string, e: VocabEntry): void {
  const headwords = e.de.split(/[^A-Za-zÄÖÜäöüß]+/).filter((w) => w.length > 2);
  if (!headwords.length) return;
  for (const lang of ['en', 'en_compact', 'ru', 'uk'] as const) {
    const gloss = e[lang];
    if (!gloss) continue;
    const asides = [...gloss.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]);
    const dash = gloss.indexOf('—');
    if (dash > 0) asides.push(gloss.slice(0, dash));
    if (!asides.length) continue;
    for (const w of headwords) {
      // Up to three trailing letters, so an aside naming an inflected form is
      // caught too: `lang` glossed "for a long time (variant of lange)" both
      // handed over the answer AND then marked `lange` wrong. Measured: the
      // widening adds exactly that one entry and no false positive anywhere in
      // the 1619-entry corpus.
      const re = new RegExp(
        `(^|[^A-Za-zÄÖÜäöüß])${w}[A-Za-zÄÖÜäöüß]{0,3}([^A-Za-zÄÖÜäöüß]|$)`,
        'i',
      );
      if (asides.some((aside) => re.test(aside)))
        fail(
          `${where} → "${e.de}"`,
          `the ${lang} gloss names "${w}" in an aside — ${lang} is the question side of the ` +
            'x-de card, so this prints the answer in its own prompt. Move the usage hint to ' +
            '`note` (it renders on the card back) and leave the gloss as meaning alone',
        );
    }
  }
}

/**
 * Every character the learner must TYPE has to be reachable from their keyboard.
 *
 * The learner reported that the `Café` card could not be answered at all: the
 * insert bar under the answer field offered ä/ö/ü/ß and nothing else, so there
 * was no way to produce the é on a non-German layout. The card was grading
 * keyboard access rather than German, and nothing noticed — the entry is
 * perfectly well-formed, correctly spelled, and passes every other check.
 *
 * The test runs on the NORMALIZED answer, which is what grading compares, so
 * characters that dissolve before comparison are not falsely demanded: the two
 * `arbeit-beruf` phrase headwords ending in `…` are fine, because
 * `stripTokenPunctuation` removes a token that is nothing but punctuation.
 */
const TYPEABLE = new RegExp(`^[A-Za-z0-9 '\\-/.,!?:;()${GERMAN_INPUT_KEYS.join('')}]*$`);
function checkAnswerIsTypeable(where: string, e: VocabEntry): void {
  const forms = [articledForm(e.de, e.pos === 'noun' ? e.gender : undefined), ...(e.accept ?? [])];
  for (const form of forms) {
    const normalized = normalizeTyped(form);
    if (TYPEABLE.test(normalized)) continue;
    const missing = [...new Set([...normalized].filter((ch) => !TYPEABLE.test(ch)))];
    fail(
      `${where} → "${e.de}"`,
      `the typed answer "${form}" needs ${missing.map((c) => `"${c}"`).join(', ')}, which is ` +
        'not on a standard keyboard and not on the insert bar (GERMAN_INPUT_KEYS in ' +
        'src/lib/typing.ts) — add the character there, or accept a typeable spelling',
    );
  }
}

const vocabFiles = new Map<string, { file: string; data: VocabFile }>();
for (const file of listFiles(join(CONTENT, 'vocab'), '.yaml')) {
  let raw: unknown;
  try {
    raw = YAML.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    fail(rel(file), `YAML parse error: ${e instanceof Error ? e.message : e}`);
    continue;
  }
  const data = validateWith(vocabFileSchema, raw, rel(file));
  if (!data) continue;
  const basename = relative(join(CONTENT, 'vocab'), file).replace(/\.yaml$/, '');
  if (data.id !== basename) fail(rel(file), `id "${data.id}" ≠ filename "${basename}"`);
  if (vocabFiles.has(data.id)) fail(rel(file), `duplicate vocab id "${data.id}"`);
  vocabFiles.set(data.id, { file: rel(file), data });

  const seen = new Set<string>();
  for (const e of data.entries) {
    if (seen.has(e.de)) fail(rel(file), `duplicate entry "${e.de}" (card ids must be unique)`);
    seen.add(e.de);
    checkIpa(rel(file), e);
    checkReflexiveForms(rel(file), e);
    checkGlossDoesNotLeakAnswer(rel(file), e);
    checkAnswerIsTypeable(rel(file), e);
  }
}

// Every headword lives in exactly one deck: a duplicate means the learner
// grinds two SRS histories for one word and coverage counts it twice. Empty:
// the corpus has no exceptions — the record stays as the one place a future
// deliberate pair would have to be declared and argued for.
const LEGACY_DUPLICATE_PAIRS: Record<string, string> = {};
{
  const decksOf = new Map<string, string[]>();
  for (const [id, { data }] of vocabFiles) {
    for (const e of data.entries) decksOf.set(e.de, [...(decksOf.get(e.de) ?? []), id]);
  }
  for (const [de, decks] of decksOf) {
    if (decks.length < 2) continue;
    if (LEGACY_DUPLICATE_PAIRS[de] === [...decks].sort().join('+')) continue;
    fail(
      `content/vocab/${decks[decks.length - 1]}.yaml`,
      `headword "${de}" already exists in ${decks
        .slice(0, -1)
        .map((d) => `content/vocab/${d}.yaml`)
        .join(', ')} — every headword lives in exactly one deck`,
    );
  }
}

// Muster decks (content/muster/): authored patterns, one pattern card per entry (ADR 0029). The
// schema holds the shape — one `___` per frame, 2–3 frames, unique entry ids, `handlung` on
// redemittel only, `from` and `focus` on their kinds only, no literal duplicate filling. What needs
// the grader or another file is here.
const DTZ_HANDLUNGEN = 'goethe-dtz-handlungen';
const handlungKeys = new Set(
  loadAnchorSources('handlung', ROOT)
    .filter((source) => source.source.id === DTZ_HANDLUNGEN)
    .flatMap((source) => source.sections.flatMap((section) => section.entries.map((e) => e.key))),
);
// The vocabulary's verbs by their forms: what lets an Umformung filling in another form of a
// strong verb count as the word its source sentence holds.
const vocabVerbs = verbIndex(
  [...vocabFiles.values()].flatMap(({ data }) =>
    data.entries
      .filter((e) => e.pos === 'verb')
      .map((e) =>
        [
          e.de,
          e.praesens_3sg,
          e.praeteritum,
          e.partizip2,
          ...Object.values(e.forms_accept ?? {}).flat(),
        ].filter((form): form is string => typeof form === 'string'),
      ),
  ),
);
const musterFiles = new Map<string, { file: string; data: MusterFile }>();
for (const file of listFiles(join(CONTENT, 'muster'), '.yaml')) {
  let raw: unknown;
  try {
    raw = YAML.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    fail(rel(file), `YAML parse error: ${e instanceof Error ? e.message : e}`);
    continue;
  }
  const data = validateWith(musterFileSchema, raw, rel(file));
  if (!data) continue;
  const basename = relative(join(CONTENT, 'muster'), file).replace(/\.yaml$/, '');
  if (data.id !== basename) fail(rel(file), `id "${data.id}" ≠ filename "${basename}"`);
  // A card id begins with its deck id, and a graded card keeps its deck's fresh cards open
  // (`eligibleFreshCards`): a Muster deck sharing a vocab deck's id would open that deck.
  if (vocabFiles.has(data.id)) fail(rel(file), `id "${data.id}" is also a vocab deck id`);
  musterFiles.set(data.id, { file: rel(file), data });
  for (const entry of data.entries) {
    const where = `${rel(file)} → "${entry.id}"`;
    // A `handlung` names the Sprachhandlung by its key, as written or as an outcome's
    // `claims:` reference (`goethe-dtz-handlungen:<key>`).
    if (entry.handlung !== undefined) {
      const key = entry.handlung.startsWith(`${DTZ_HANDLUNGEN}:`)
        ? entry.handlung.slice(DTZ_HANDLUNGEN.length + 1)
        : entry.handlung;
      if (!handlungKeys.has(key))
        fail(
          where,
          `handlung "${entry.handlung}" is no Sprachhandlung in data/handlungslisten/goethe-dtz.yaml`,
        );
    }
    // Some kinds name the focus tags an entry practises (`FOCUS_KINDS`): registered ones, each
    // introduced by a topic at or below the entry's level, or its pull would deal a card for a
    // weakness the learner cannot have yet.
    for (const tag of entry.focus ?? []) {
      const owner = focusIntroducedBy[tag];
      const topic = owner === undefined ? undefined : topics.get(owner);
      if (!topic)
        fail(
          where,
          `focus "${tag}" is not in focusIntroducedBy (packages/content/src/focus-tags.ts)`,
        );
      else if (LEVELS.indexOf(topic.data.level) > LEVELS.indexOf(entry.level))
        fail(
          where,
          `focus "${tag}" is introduced at ${topic.data.level} (${owner}), above the entry's level ${entry.level}`,
        );
    }
    entry.frames.forEach((frame, i) => {
      const fillings = [frame.answer, ...(frame.accept ?? [])];
      // A form kind asks its phrase in a case, or a preposition with its article (ADR 0034).
      if (data.kind === 'deklination' && frame.from !== undefined)
        for (const filling of fillings) {
          const problem = deklinationProblem({
            from: frame.from,
            filling,
            citation: entry.de,
            opensSentence: gapOpensSentence(frame.de),
          });
          if (problem) fail(where, `frame ${i + 1}: ${problem}`);
        }
      if (data.kind === 'praeposition')
        for (const problem of praepositionProblems(fillings))
          fail(where, `frame ${i + 1}: ${problem}`);
      // A transformation adds no vocabulary: every content word of a filling has a counterpart
      // in the source sentence (`umformungNewWords`, with what it cannot see).
      if (data.kind === 'umformung' && frame.from !== undefined)
        for (const filling of fillings) {
          const added = umformungNewWords(filling, frame.from, vocabVerbs);
          if (added.length > 0)
            fail(
              where,
              `frame ${i + 1}: the filling "${filling}" adds ${added.map((w) => `"${w}"`).join(', ')}, ` +
                'which the source sentence in from does not hold; a transformation changes word order ' +
                'and function words only',
            );
        }
      // Two fillings the grader cannot tell apart are one filling listed twice.
      const seen = new Map<string, string>();
      for (const filling of fillings) {
        const key = normalizeTyped(filling);
        const twin = seen.get(key);
        if (twin !== undefined)
          fail(where, `frame ${i + 1}: "${filling}" and "${twin}" grade as the same filling`);
        seen.set(key, filling);
        if (!TYPEABLE.test(key))
          fail(
            where,
            `frame ${i + 1}: the filling "${filling}" needs a character that is neither on a ` +
              'standard keyboard nor on the insert bar (GERMAN_INPUT_KEYS, src/lib/typing.ts)',
          );
      }
    });
  }
}

// The grammar inventory is the structural counterpart to the Wortliste: it is
// what makes "this level is complete" a measured claim instead of an asserted
// one. It cannot be checked against the focus taxonomy — a point whose tag is
// unregistered is the normal way an unwritten structure shows up — so what is
// enforced here is only that the file itself stays trustworthy: unique ids,
// real levels, a known strand, resolvable `deepens` and `claims` edges, and
// reference-only points that name a topic which exists.
{
  const file = join(ROOT, 'data', 'grammar-inventory.yaml');
  try {
    const inventory = YAML.parse(readFileSync(file, 'utf8')) as {
      tracks?: GrammarTrack[];
      points?: GrammarPoint[];
    };
    const tracks = inventory.tracks ?? [];
    const points = inventory.points ?? [];
    const trackIds = new Set<string>();
    for (const track of tracks) {
      if (trackIds.has(track.id))
        fail('data/grammar-inventory.yaml', `duplicate grammar track id "${track.id}"`);
      trackIds.add(track.id);
      if (!(GRAMMAR_STRANDS as readonly string[]).includes(track.strand))
        fail(
          'data/grammar-inventory.yaml',
          `track "${track.id}" has unknown strand "${track.strand}"`,
        );
      if (!track.de || !track.en || !Number.isFinite(track.order))
        fail('data/grammar-inventory.yaml', `track "${track.id}" needs de, en and a numeric order`);
    }
    const ids = new Set(points.map((p) => p.id));
    // Every `<source-id>:<entry-key>` any strukturenliste defines. A `claims:` ref that resolves
    // to nothing is a citation to a document that does not say it — the one defect in this file
    // that would quietly inflate the anchored figure.
    const knownRefs = new Set<string>();
    for (const src of loadStructureSources(ROOT))
      for (const section of src.sections)
        for (const entry of section.entries) knownRefs.add(entryRef(src.source.id, entry.key));
    const seen = new Set<string>();
    for (const point of points) {
      if (seen.has(point.id))
        fail('data/grammar-inventory.yaml', `duplicate point id "${point.id}"`);
      seen.add(point.id);

      // `level: {reception, production}` replaced `standard_level`. Both shapes are
      // read by packages/content/src/grammar-coverage.ts so the migration did not have to be atomic, but a row
      // carrying neither can be placed at no level at all and must not pass.
      const production = point.level?.production ?? point.standard_level;
      const reception = point.level?.reception ?? production;
      if (!production)
        fail(
          'data/grammar-inventory.yaml',
          `point "${point.id}" declares no level: {reception, production}`,
        );
      for (const [field, value] of [
        ['production', production],
        ['reception', reception],
      ] as const)
        if (value && !(CEFR_LEVELS as readonly string[]).includes(value))
          fail(
            'data/grammar-inventory.yaml',
            `point "${point.id}" has unknown level.${field} "${value}"`,
          );
      // You do not produce a structure before you can recognise it. A row asserting otherwise has
      // its two levels swapped, which would make the reception view report the opposite of reality.
      // Guarded on both being *known* levels: `indexOf` returns -1 for an unknown one, so an
      // already-reported typo would otherwise also report itself as an ordering defect.
      const known = (v?: string) => !!v && (CEFR_LEVELS as readonly string[]).includes(v);
      if (
        known(production) &&
        known(reception) &&
        CEFR_LEVELS.indexOf(reception as (typeof CEFR_LEVELS)[number]) >
          CEFR_LEVELS.indexOf(production as (typeof CEFR_LEVELS)[number])
      )
        fail(
          'data/grammar-inventory.yaml',
          `point "${point.id}" has level.reception ${reception} later than level.production ${production} — reception cannot follow production`,
        );

      if (!point.strand || !(GRAMMAR_STRANDS as readonly string[]).includes(point.strand))
        fail(
          'data/grammar-inventory.yaml',
          `point "${point.id}" has unknown strand "${point.strand ?? ''}" — one of ${GRAMMAR_STRANDS.join(', ')}`,
        );

      if (!point.track || !trackIds.has(point.track))
        fail(
          'data/grammar-inventory.yaml',
          `point "${point.id}" has unknown track "${point.track ?? ''}"`,
        );

      // `deepens` is the spiral as data. A dangling target, a self-edge or an edge pointing at a
      // LATER point would each draw a ladder that does not exist — and the strand view is drawn
      // from exactly these edges.
      for (const target of point.deepens ?? []) {
        if (target === point.id)
          fail('data/grammar-inventory.yaml', `point "${point.id}" deepens itself`);
        else if (!ids.has(target))
          fail(
            'data/grammar-inventory.yaml',
            `point "${point.id}" deepens unknown point "${target}"`,
          );
        else {
          const base = points.find((p) => p.id === target)!;
          const baseLevel = base.level?.production ?? base.standard_level;
          if (
            production &&
            baseLevel &&
            CEFR_LEVELS.indexOf(baseLevel as (typeof CEFR_LEVELS)[number]) >
              CEFR_LEVELS.indexOf(production as (typeof CEFR_LEVELS)[number])
          )
            fail(
              'data/grammar-inventory.yaml',
              `point "${point.id}" (${production}) deepens "${target}", which is taught later (${baseLevel})`,
            );
        }
      }

      for (const claim of point.claims ?? [])
        if (!knownRefs.has(claim))
          fail(
            'data/grammar-inventory.yaml',
            `point "${point.id}" claims "${claim}", which no file in data/strukturenlisten/ defines`,
          );

      if (!point.reference_only && !point.focus?.length)
        fail(
          'data/grammar-inventory.yaml',
          `point "${point.id}" declares neither focus tags nor reference_only — nothing could ever mark it taught`,
        );
      // reference_only is the escape hatch for knowledge that names no
      // confusion, and `taught_in` is the price of using it. Without one the
      // point would be asserted rather than earned — the exact failure mode
      // the inventory was built to end.
      if (point.reference_only && !point.taught_in?.length)
        fail(
          'data/grammar-inventory.yaml',
          `point "${point.id}" is reference_only but names no taught_in topic — the escape hatch still has to be paid for`,
        );
      for (const topic of point.taught_in ?? [])
        if (!topics.has(topic))
          fail(
            'data/grammar-inventory.yaml',
            `point "${point.id}" is taught_in unknown topic "${topic}"`,
          );
    }
  } catch (e) {
    fail('data/grammar-inventory.yaml', `unreadable: ${e instanceof Error ? e.message : e}`);
  }
}

const exerciseSets = new Map<string, { file: string; data: ExerciseSet }>();
for (const file of listFiles(join(CONTENT, 'exercises'), '.yaml')) {
  let raw: unknown;
  try {
    raw = YAML.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    fail(rel(file), `YAML parse error: ${e instanceof Error ? e.message : e}`);
    continue;
  }
  const data = validateWith(exerciseSetSchema, raw, rel(file));
  if (!data) continue;
  const id = relative(join(CONTENT, 'exercises'), file)
    .split(sep)
    .join('/')
    .replace(/\.yaml$/, '');
  exerciseSets.set(id, { file: rel(file), data });
}

/**
 * German cardinals a dictation can spell out, and the clause each instruction language
 * must carry when it does (see the `listen` case below). Cardinals only — `ein`/`eine`
 * are articles far more often than numbers.
 */
const NUMBER_WORDS =
  /\b(null|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|dreizehn|vierzehn|fünfzehn|sechzehn|siebzehn|achtzehn|neunzehn|zwanzig|dreißig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig|hundert|tausend)\b/i;
const NUMBER_CLAUSE = {
  en: /numbers?\b[^.]*\bwords\b/i,
  ru: /словами/i,
  uk: /словами/i,
} as const;

const LISTENING_PLAN_FILE = 'data/listening-plan.yaml';
let listeningPlan: ListeningPlan | undefined;
try {
  const raw = YAML.parse(readFileSync(join(ROOT, LISTENING_PLAN_FILE), 'utf8')) as unknown;
  listeningPlan = validateWith(listeningPlanSchema, raw, LISTENING_PLAN_FILE);
} catch (e) {
  fail(LISTENING_PLAN_FILE, `unreadable: ${e instanceof Error ? e.message : e}`);
}
const plannedListening = new Map<string, { level: string }>([
  ...(listeningPlan?.units ?? []).flatMap((unit) =>
    unit.artifacts.map((artifact) => [artifact.id, { level: unit.level }] as const),
  ),
  ...(listeningPlan?.collections ?? []).flatMap((collection) =>
    collection.artifacts.map((artifact) => [artifact.id, { level: collection.level }] as const),
  ),
]);

const listeningArtifacts = new Map<string, { file: string; data: ListeningArtifact }>();
// Every retained listening brief a record points at; a brief file nothing points at fails below.
const retainedListeningBriefs = new Set<string>();
const fileSha256 = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
for (const file of listFiles(join(CONTENT, 'listening'), '.yaml')) {
  const raw = YAML.parse(readFileSync(file, 'utf8')) as unknown;
  const data = validateWith(listeningArtifactSchema, raw, rel(file));
  if (!data) continue;
  const path = relative(join(CONTENT, 'listening'), file)
    .split(sep)
    .join('/')
    .replace(/\.yaml$/, '');
  const basename = path.split('/').at(-1)!;
  const levelDir = path.split('/')[0]!;
  if (data.id !== basename) fail(rel(file), `id "${data.id}" ≠ filename "${basename}"`);
  if (data.level.toLowerCase() !== levelDir)
    fail(rel(file), `level directory "${levelDir}" ≠ level "${data.level}"`);
  // Artifact ids are globally unique by construction — the plan rejects duplicates and every
  // committed artifact must be planned — so items may reference one by bare id. Checked rather
  // than assumed, because the failure would be a silent overwrite.
  const id = data.id;
  if (listeningArtifacts.has(id)) fail(rel(file), `duplicate listening artifact id "${id}"`);
  const planned = plannedListening.get(data.id);
  if (!planned) fail(rel(file), `artifact "${data.id}" is absent from ${LISTENING_PLAN_FILE}`);
  else if (planned.level !== data.level)
    fail(rel(file), 'artifact level differs from the listening plan');
  const audioFile = join(ROOT, listeningAudioPath(data.level, data.id));
  if (!existsSync(audioFile))
    fail(
      rel(file),
      `published audio ${listeningAudioPath(data.level, data.id)} is missing — a committed artifact record means its approved recording is committed too`,
    );
  const provenance = join(ROOT, data.provenance);
  if (!existsSync(provenance)) fail(rel(file), `provenance "${data.provenance}" does not resolve`);
  else {
    const manifest = JSON.parse(readFileSync(provenance, 'utf8')) as {
      published_audio_sha256?: string;
      generation_brief?: { status?: string; path?: string; sha256?: string };
      contextual_sources?: Array<{
        sound_id?: number;
        license?: string;
        original_sha256?: string;
      }>;
    };
    // The manifest's own shape — version, what cleared it, its voices and their claims — is
    // `audioProvenanceProblems`; what needs a file in this repository is checked here.
    for (const problem of audioProvenanceProblems(manifest, data.id)) fail(rel(file), problem);
    // Two hashes, two jobs: `master_audio_sha256` is the WAV QA ran on (and a reviewer heard, when
    // one did), which stays in the studio and is a provenance record only;
    // `published_audio_sha256` is the MP3 in this repo, the one that can be checked against a file.
    if (existsSync(audioFile) && manifest.published_audio_sha256 !== fileSha256(audioFile))
      fail(rel(file), 'published audio hash does not match provenance');
    for (const source of manifest.contextual_sources ?? []) {
      if (
        !source.sound_id ||
        !source.original_sha256 ||
        !['CC0-1.0', 'CC-BY-4.0'].includes(source.license ?? '')
      ) {
        fail(
          rel(file),
          'contextual source requires a Freesound id, allowed licence, and original hash',
        );
        continue;
      }
      const sourceDir = join(ROOT, 'data', 'audio-sources', 'freesound', String(source.sound_id));
      const originals = existsSync(sourceDir)
        ? readdirSync(sourceDir).filter((name) => name.startsWith('original.'))
        : [];
      if (
        originals.length !== 1 ||
        fileSha256(join(sourceDir, originals[0]!)) !== source.original_sha256
      )
        fail(rel(file), `contextual source ${source.sound_id} is missing or changed`);
    }
    // Only a retained brief has a file; its shape (and the fileless statuses') is checked above.
    const brief = manifest.generation_brief;
    if (brief?.status === 'retained' && brief.path) {
      retainedListeningBriefs.add(brief.path);
      if (!existsSync(join(ROOT, brief.path)))
        fail(rel(file), `retained generation brief "${brief.path}" does not resolve`);
      else if (brief.sha256 !== fileSha256(join(ROOT, brief.path)))
        fail(rel(file), 'retained generation brief hash does not match provenance');
    }
  }
  for (const problem of listeningCueProblems(data)) fail(rel(file), problem);
  listeningArtifacts.set(id, { file: rel(file), data });
}
// A listening brief file exists only because a record retains it; one nobody points at is a
// superseded or stray brief that would read as provenance of nothing.
for (const name of readdirSync(join(ROOT, 'data', 'prompts')).filter((name) =>
  name.endsWith('-listening.md'),
))
  if (!retainedListeningBriefs.has(`data/prompts/${name}`))
    fail(`data/prompts/${name}`, 'no listening provenance record retains this brief');

const readings = new Map<string, { file: string; data: Reading }>();
for (const file of listFiles(join(CONTENT, 'reading'), '.yaml')) {
  let raw: unknown;
  try {
    raw = YAML.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    fail(rel(file), `YAML parse error: ${e instanceof Error ? e.message : e}`);
    continue;
  }
  const data = validateWith(readingSchema, raw, rel(file));
  if (!data) continue;
  const id = relative(join(CONTENT, 'reading'), file)
    .split(sep)
    .join('/')
    .replace(/\.yaml$/, '');
  readings.set(id, { file: rel(file), data });
}

const documents = new Map<string, { file: string; data: VisualDocument }>();
for (const file of listFiles(join(CONTENT, 'documents'), '.yaml')) {
  const raw = YAML.parse(readFileSync(file, 'utf8')) as unknown;
  const data = validateWith(visualDocumentSchema, raw, rel(file));
  if (!data) continue;
  const id = relative(join(CONTENT, 'documents'), file)
    .split(sep)
    .join('/')
    .replace(/\.yaml$/, '');
  documents.set(id, { file: rel(file), data });
  if (data.asset && !existsSync(join(ROOT, 'public', data.asset.replace(/^\//, ''))))
    fail(rel(file), `asset "${data.asset}" does not exist under public/`);
}

const wordFields = new Map<string, { file: string; data: WordField }>();
for (const file of listFiles(join(CONTENT, 'wortfelder'), '.yaml')) {
  const raw = YAML.parse(readFileSync(file, 'utf8')) as unknown;
  const data = validateWith(wordFieldSchema, raw, rel(file));
  if (!data) continue;
  const id = relative(join(CONTENT, 'wortfelder'), file)
    .split(sep)
    .join('/')
    .replace(/\.yaml$/, '');
  if (data.id !== id) fail(rel(file), `id "${data.id}" ≠ filename "${id}"`);
  wordFields.set(id, { file: rel(file), data });
}

const wortnetze = new Map<string, { file: string; data: Wortnetz }>();
for (const file of listFiles(join(CONTENT, 'wortnetze'), '.yaml')) {
  let raw: unknown;
  try {
    raw = YAML.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    fail(rel(file), `YAML parse error: ${error instanceof Error ? error.message : error}`);
    continue;
  }
  const data = validateWith(wortnetzSchema, raw, rel(file));
  if (!data) continue;
  const id = relative(join(CONTENT, 'wortnetze'), file)
    .split(sep)
    .join('/')
    .replace(/\.yaml$/, '');
  if (data.id !== id) fail(rel(file), `id "${data.id}" ≠ filename "${id}"`);
  wortnetze.set(id, { file: rel(file), data });
}

const discoveries = new Map<string, { file: string; data: Discovery; body: string }>();
for (const file of listFiles(join(CONTENT, 'discovery'), '.mdx')) {
  const src = readFileSync(file, 'utf8');
  const raw = parseFrontmatter(src, rel(file));
  if (raw === undefined) continue;
  const data = validateWith(discoverySchema, raw, rel(file));
  if (!data) continue;
  const id = relative(join(CONTENT, 'discovery'), file)
    .split(sep)
    .join('/')
    .replace(/\.mdx$/, '');
  const basename = id.split('/').at(-1)!;
  const levelDir = id.split('/')[0]?.toUpperCase();
  if (data.id !== basename) fail(rel(file), `id "${data.id}" ≠ filename "${basename}"`);
  if (data.level !== levelDir) fail(rel(file), `level ${data.level} ≠ directory ${levelDir}`);
  for (const image of data.images) {
    if (!image.src.startsWith('/'))
      fail(
        rel(file),
        `image src "${image.src}" must be a local /path under public/ (committed asset, never a hotlink)`,
      );
    else if (!existsSync(join(ROOT, 'public', image.src.replace(/^\//, ''))))
      fail(rel(file), `image "${image.src}" does not exist under public/`);
  }
  discoveries.set(id, {
    file: rel(file),
    data,
    body: src.replace(/^---\r?\n[\s\S]*?\r?\n---(\r?\n|$)/, ''),
  });
}

const references = new Map<string, { file: string; data: ReferenceData }>();
for (const file of listFiles(join(CONTENT, 'reference-data'), '.yaml')) {
  let raw: unknown;
  try {
    raw = YAML.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    fail(rel(file), `YAML parse error: ${error instanceof Error ? error.message : error}`);
    continue;
  }
  const data = validateWith(referenceDataSchema, raw, rel(file));
  if (!data) continue;
  const id = relative(join(CONTENT, 'reference-data'), file).replace(/\.yaml$/, '');
  if (data.id !== id) fail(rel(file), `id "${data.id}" ≠ filename "${id}"`);
  references.set(id, { file: rel(file), data });
}

// ---------------------------------------------------------------------------
// Cross-checks
// ---------------------------------------------------------------------------

// A briefe template walks the same sections the page lists above it, so a line naming a
// section that does not exist would render an unlabelled row and silently break the
// column-wise register contrast the templates exist for. zod cannot see across the two
// arrays; this can.
for (const { file, data } of references.values()) {
  if (data.id !== 'briefe') continue;
  const sectionIds = new Set(data.sections.map((section) => section.id));
  for (const template of data.templates) {
    for (const line of template.lines) {
      if (!sectionIds.has(line.section))
        fail(
          file,
          `template "${template.id}" has a line in section "${line.section}", which is not one of: ${[...sectionIds].join(', ')}`,
        );
    }
  }
}

// Every page-level `focus` list on a reference file is the derived Referenz→topic edge
// (ADR 0001): tags only, resolved through focusIntroducedBy at build time. A tag the
// allowlist does not know would render no chip and no error, so it is rejected here.
for (const { file, data } of references.values()) {
  const pageFocus = (data as { focus?: string[] }).focus ?? [];
  for (const tag of pageFocus) {
    if (!focusIntroducedBy[tag])
      fail(
        file,
        `page-level focus "${tag}" is not in focusIntroducedBy (packages/content/src/focus-tags.ts)`,
      );
  }
}

// The Zeitformen page claims, for every verb form, the level at which the course teaches it.
// That is precisely the kind of claim a reference page carries for years without anyone
// re-deriving it, so it is checked rather than trusted: the tags must be real, and a form may
// not claim to be productive *earlier* than the first topic that teaches any part of it.
// The teaching topic itself is never written in the YAML — the page reads it out of
// focusIntroducedBy at build time, so there is nothing here to drift.
for (const { file, data } of references.values()) {
  if (data.id !== 'zeitformen') continue;
  for (const form of data.forms) {
    let earliest: number | undefined;
    for (const tag of form.focus) {
      const owner = focusIntroducedBy[tag];
      if (!owner) {
        fail(
          file,
          `form "${form.id}" names focus "${tag}", which is not in focusIntroducedBy (packages/content/src/focus-tags.ts)`,
        );
        continue;
      }
      const topic = topics.get(owner);
      if (!topic) {
        fail(
          file,
          `form "${form.id}": focus "${tag}" is introduced by "${owner}", which is not a topic`,
        );
        continue;
      }
      const rank = LEVELS.indexOf(topic.data.level);
      if (earliest === undefined || rank < earliest) earliest = rank;
    }
    if (earliest !== undefined && LEVELS.indexOf(form.level) < earliest)
      fail(
        file,
        `form "${form.id}" claims ${form.level}, but the earliest topic teaching any of its ` +
          `focus tags is ${LEVELS[earliest]} — a reference page may show later language early, never earlier`,
      );
  }
}

// The Adjektivendungen page and the rule pages (Passiv, Wortstellung) badge every section with the
// level at which the course first expects it — the same claim Zeitformen makes per form, held the
// same way: a section's tags must be real, its level may not precede the earliest topic teaching
// any of them, and a table row (a Genitiv added later) may not claim an earlier level than its
// table. Every section's tags also appear in the page-level `focus`, which is the edge the topics
// read to link here.
for (const { file, data } of references.values()) {
  let sections: { name: string; level: Level; focus: string[] }[];
  if (data.id === 'adjektivendungen')
    sections = [
      { name: 'decision', ...data.decision },
      ...data.paradigms.map((p) => ({ name: `paradigm "${p.id}"`, ...p })),
      { name: 'en_zone', ...data.en_zone },
      { name: 'participles', ...data.participles },
      { name: 'participles.extended', ...data.participles.extended },
      { name: 'comparison', ...data.comparison },
      ...data.mistakes.map((m, i) => ({ name: `mistake ${i + 1}`, ...m })),
    ];
  else if ('sections' in data && data.id !== 'briefe')
    sections = data.sections.map((s) => ({ name: `section "${s.id}"`, ...s }));
  else continue;
  const pageFocus = new Set(data.focus);
  for (const section of sections) {
    let earliest: number | undefined;
    for (const tag of section.focus) {
      if (!pageFocus.has(tag))
        fail(file, `${section.name} names focus "${tag}", which the page-level focus lacks`);
      const topic = topics.get(focusIntroducedBy[tag] ?? '');
      if (!topic) {
        fail(file, `${section.name}: focus "${tag}" is not introduced by any topic`);
        continue;
      }
      const rank = LEVELS.indexOf(topic.data.level);
      if (earliest === undefined || rank < earliest) earliest = rank;
    }
    if (earliest !== undefined && LEVELS.indexOf(section.level) < earliest)
      fail(
        file,
        `${section.name} claims ${section.level}, but the earliest topic teaching its focus tags is ` +
          `${LEVELS[earliest]} — a reference page may show later language early, never earlier`,
      );
  }
  if ('sections' in data)
    for (const section of data.sections)
      for (const row of section.rows)
        if (row.level && LEVELS.indexOf(row.level) < LEVELS.indexOf(section.level))
          fail(
            file,
            `section "${section.id}" row "${row.label.de}" claims ${row.level}, before its section's ${section.level}`,
          );
  if (!('paradigms' in data)) continue;
  for (const paradigm of data.paradigms) {
    const floor = LEVELS.indexOf(paradigm.level);
    for (const row of paradigm.rows)
      if (LEVELS.indexOf(row.level) < floor)
        fail(
          file,
          `paradigm "${paradigm.id}" ${row.case} row claims ${row.level}, before its table's ${paradigm.level}`,
        );
    for (const word of paradigm.words)
      if (LEVELS.indexOf(word.level) < floor)
        fail(
          file,
          `paradigm "${paradigm.id}" word "${word.de}" claims ${word.level}, before its table's ${paradigm.level}`,
        );
  }
}

// A discovery piece's `topics` must resolve, exactly like a topic's own refs. Checked in
// the cross-check pass rather than in the loader because the topic map is only complete
// here. The edge is deliberately ONE-WAY and non-blocking: a topic never lists its pieces,
// and neither side is required to exist — the piece is an aside on the lesson page, not a
// step in it, and opening one still writes no attempt, card, readAt or mastery.
for (const [id, { file, data }] of discoveries) {
  for (const topicId of data.topics) {
    if (!topics.has(topicId))
      fail(file, `topics ref "${topicId}" does not resolve to a topic (discovery "${id}")`);
  }
}

for (const [id, { file, data }] of topics) {
  for (const p of data.prerequisites) {
    if (!topics.has(p)) fail(file, `prerequisite "${p}" does not resolve to a topic`);
    if (p === id) fail(file, `topic lists itself as a prerequisite`);
  }
  for (const v of data.elements.vocab) {
    if (!vocabFiles.has(v))
      fail(file, `vocab ref "${v}" does not resolve to content/vocab/${v}.yaml`);
  }
  for (const ex of data.elements.exercises) {
    if (!exerciseSets.has(ex))
      fail(file, `exercise ref "${ex}" does not resolve to content/exercises/${ex}.yaml`);
  }
  if (data.elements.article !== `${id}.mdx`)
    fail(file, `elements.article "${data.elements.article}" must be "${id}.mdx"`);

  // The recommended path advances a topic on its first role: practice set (see
  // primaryPractice in src/lib/content.ts). A topic without one can never be
  // completed, so the Lernpfad would stop on it forever.
  if (!data.elements.exercises.some((ex) => exerciseSets.get(ex)?.data.role === 'practice'))
    fail(
      file,
      'topic owns no role: practice exercise set — the Lernpfad could never advance past it',
    );

  /**
   * `primary_practice` decides what completing the Lernpfad step means, so it must be one of the
   * topic's own practice sets and it must be stated. It used to be "the first practice set in the
   * array": reordering the page silently moved it, and adding items to whichever set won the race
   * silently lengthened the step.
   */
  const primary = data.elements.primary_practice;
  if (primary === undefined) fail(file, 'elements.primary_practice is not declared');
  else if (!data.elements.exercises.includes(primary))
    fail(file, `elements.primary_practice "${primary}" is not in elements.exercises`);
  else if (exerciseSets.get(primary)?.data.role !== 'practice')
    fail(file, `elements.primary_practice "${primary}" is not a role: practice set`);
  else if (exerciseSets.get(primary)?.data.activity !== 'core')
    fail(file, `elements.primary_practice "${primary}" must declare activity: core`);

  const coreActivities = data.elements.exercises.filter(
    (setId) => exerciseSets.get(setId)?.data.activity === 'core',
  );
  if (coreActivities.length !== 1) {
    fail(file, `topic must own exactly one activity: core set; found ${coreActivities.length}`);
  } else if (primary && coreActivities[0] !== primary) {
    fail(
      file,
      `activity: core set "${coreActivities[0]}" must equal primary_practice "${primary}"`,
    );
  }
  const coreSet =
    coreActivities.length === 1 ? exerciseSets.get(coreActivities[0]!)?.data : undefined;
  if (coreSet && (coreSet.items.length < 8 || coreSet.items.length > 15)) {
    fail(
      file,
      `activity: core must contain 8–15 scaffolded items; found ${coreSet.items.length} in "${coreActivities[0]}"`,
    );
  }

  const applications = data.elements.exercises
    .map((setId) => exerciseSets.get(setId)?.data)
    .filter((set): set is ExerciseSet => set?.activity === 'application');
  if (!applications.some((set) => set.items.some((item) => PRODUCTION_TYPES.has(item.type)))) {
    fail(
      file,
      'topic needs at least one activity: application set with productive retrieval; a listening-only transfer does not prove the learner can use the material',
    );
  }

  for (const probe of data.elements.probes) {
    const set = exerciseSets.get(probe);
    if (!set)
      fail(file, `probe ref "${probe}" does not resolve to content/exercises/${probe}.yaml`);
    else if (set.data.role !== 'probe')
      fail(file, `elements.probes lists "${probe}", which is role: ${set.data.role}`);
  }

  // Item mix (see "Item mix" in CLAUDE.md).
  //
  // Recognition items are cheap to author and cheap to answer, so a catalog drifts toward
  // them on its own. The pilot learner scored 93% on `mc`, 94% on `match` and 45/45 on
  // `order`, against 54% on `translate` — the constrained formats had stopped telling us
  // anything, while the one that discriminates was 13% of the catalog. These bounds keep a
  // topic's practice honest, and they are checked per topic rather than per set so that a
  // set may still specialize (a Hören set is all `listen`, and should be).
  //
  // `audio-comprehension` is excluded from **both** sides of these ratios, not just the
  // numerator. The bar governs written item formats: its rationale is that the learner "picks
  // from what is already on screen and never has to produce it", and production is exactly what
  // a listening comprehension task cannot ask for without conflating two skills. Counting it in
  // the denominator alone made every recorded item buy a topic more room for written
  // recognition — publishing the 41-recording corpus (82 items) would have loosened the
  // selection cap on 38 of 41 topics and the mc cap on 27, silently, with `a1/artikel-genus`
  // going from exactly at its cap to one item under it.
  const practiceItems = data.elements.exercises
    .filter((ex) => exerciseSets.get(ex)?.data.role === 'practice')
    .flatMap((ex) => exerciseSets.get(ex)!.data.items)
    .filter((i) => i.type !== 'audio-comprehension');
  if (practiceItems.length > 0) {
    const count = (t: string) => practiceItems.filter((i) => i.type === t).length;
    const selection = count('mc') + count('match') + count('order');

    if (count('translate') < 2)
      fail(
        file,
        `topic's practice has ${count('translate')} translate item(s); at least 2 are required — ` +
          'free production of a whole sentence is the only format here that reliably discriminates',
      );
    if (count('mc') * 3 > practiceItems.length)
      fail(
        file,
        `${count('mc')} of ${practiceItems.length} practice items are mc (over one third) — ` +
          'recognition cannot carry a topic',
      );
    if (selection * 100 > practiceItems.length * MAX_SELECTION_PERCENT)
      fail(
        file,
        `${selection} of ${practiceItems.length} practice items are mc/match/order ` +
          `(${Math.round((100 * selection) / practiceItems.length)}%, cap ${MAX_SELECTION_PERCENT}%) — ` +
          'the learner picks from what is already on screen and never has to produce it',
      );
  }

  // `order` specifically, capped per SET rather than per topic.
  //
  // It hands the learner every token and asks only for the sequence, which makes it
  // scaffolding for a first encounter with a word-order rule rather than a test of one —
  // CLAUDE.md says exactly that, and the pilot learner's 99% over 78 attempts says it has
  // stopped carrying information. The topic-level caps above cannot see a single set that
  // is mostly `order`, because a sibling set's translate items dilute the ratio; this is
  // per set for that reason. Two is the "a couple per set" the authoring rule already asks
  // for, written down where it can be enforced.
  for (const setId of data.elements.exercises) {
    const set = exerciseSets.get(setId);
    if (!set) continue;
    const orders = set.data.items.filter((i) => i.type === 'order');
    if (orders.length > MAX_ORDER_PER_SET)
      fail(
        set.file,
        `${orders.length} order items (${orders.map((i) => i.id).join(', ')}), cap ${MAX_ORDER_PER_SET} per set — ` +
          'order gives the learner every token and only asks for the sequence, so it is ' +
          'first-encounter scaffolding, not a test of the rule; replace the extras with a ' +
          'translate or cloze of the same word order',
      );
  }
  for (const r of data.elements.reading) {
    if (!readings.has(r))
      fail(file, `reading ref "${r}" does not resolve to content/reading/${r}.yaml`);
  }
  if (data.elements.pretest !== undefined) {
    const pre = exerciseSets.get(data.elements.pretest);
    if (!pre) {
      fail(
        file,
        `pretest ref "${data.elements.pretest}" does not resolve to content/exercises/${data.elements.pretest}.yaml`,
      );
    } else if (pre.data.topic !== id) {
      fail(
        file,
        `pretest set "${data.elements.pretest}" has topic backref "${pre.data.topic}", expected "${id}"`,
      );
    } else if (pre.data.role !== 'pretest') {
      fail(file, `pretest set "${data.elements.pretest}" must declare role: pretest`);
    }
    if (data.elements.exercises.includes(data.elements.pretest))
      fail(file, `pretest set "${data.elements.pretest}" must not also be listed in exercises`);
  }
}

// The lexical verbs a cloze gap may ask for, from every deck: a gap asking for one must be cued.
const clozeVerbs = verbLexicon(
  [...vocabFiles.values()].flatMap(({ data }) => data.entries.filter((e) => e.pos === 'verb')),
);

const canonicalNetworkRelations = new Map<string, string>();
const vocabHeadwords = new Map(
  [...vocabFiles].map(([id, entry]) => [id, new Set(entry.data.entries.map((word) => word.de))]),
);
for (const { file, data } of wortnetze.values()) {
  const members = new Map(
    data.members.map((member) => [member.id, member.kind === 'card' ? member.ref.de : member.de]),
  );
  for (const problem of wortnetzCardRefProblems(data, vocabHeadwords)) fail(file, problem);
  for (const relation of data.relations) {
    const key = `${members.get(relation.from)}::${members.get(relation.to)}::${relation.type}`;
    const previous = canonicalNetworkRelations.get(key);
    if (previous) fail(file, `canonical relation "${key}" duplicates ${previous}`);
    else canonicalNetworkRelations.set(key, file);
  }
}

// Checkpoints and placements are data, not wiring: `getCheckpoints()` / `getPlacements()`
// (src/lib/content.ts) find every set of the role, read its level off its directory and
// give it the page /checkpoint/<dir> or /einstufung/<dir>. The directory is the level that owns
// the set, and a level can own only one of each — a second would fight for the same route.
{
  const routed = [
    { role: 'checkpoint', route: 'checkpoint' },
    { role: 'placement', route: 'einstufung' },
  ] as const;
  for (const { role, route } of routed) {
    const byLevel = new Map<string, string>();
    for (const [setId, { file, data }] of exerciseSets) {
      if (data.role !== role || data.retired) continue;
      const dir = setId.split('/')[0]!;
      const other = byLevel.get(dir);
      if (other)
        fail(
          file,
          `a second ${dir.toUpperCase()} ${role} ("${other}" already exists) — both would claim /${route}/${dir}`,
        );
      byLevel.set(dir, setId);
    }
  }
}

/**
 * A teaching set's name says its owner and its job (ADR 0014): `<topic>`, `<topic>-produktion`,
 * `<topic>-<point>[-transfer]`, `<topic>-hoeren`, `<topic>-diktat`, `<topic>-dokument`,
 * `<topic>[-<point>]-ausblenden` / `-remediation`, `<topic>-aufgabe[-<n>]` for a recording task set
 * (its own rules are `taskSetProblems`), `<topic>-schreiben` / `-sprechen` for a writing or speaking
 * task, and `drill-<focus>` for drills. Without the
 * rule, names drifted into five conventions, and a name stopped telling an editor which topic a
 * file belongs to.
 *
 * And no set may take an id the rename map retired: an attempt logged under that id would be
 * filed under the set the map points to.
 */
const TRANSFER_SUFFIX =
  /-(produktion|transfer|hoeren|diktat|dokument|schreiben|sprechen|aufgabe(-\d+)?)$/;
/** A stimulus set's suffix names a task (ADR 0019), and the skill it is built for. */
const TASK_SUFFIX_SKILL: [RegExp, string][] = [
  [/-(hoeren|diktat|aufgabe(-\d+)?)$/, 'hoeren'],
  [/-dokument$/, 'lesen'],
  [/-schreiben$/, 'schreiben'],
  [/-sprechen$/, 'sprechen'],
];
for (const [setId, { file, data }] of exerciseSets) {
  if (Object.hasOwn(SET_ID_MIGRATION, setId))
    fail(
      file,
      `"${setId}" is a retired set id, renamed to "${SET_ID_MIGRATION[setId]}" — pick another name`,
    );
  if (!['practice', 'drill', 'pretest'].includes(data.role)) continue;
  const name = setId.split('/')[1]!;
  if (name.startsWith('drill-')) {
    if (data.role !== 'drill') fail(file, `only a role: drill set may be named drill-*`);
    continue;
  }
  if (name !== data.topic && !name.startsWith(`${data.topic}-`)) {
    fail(
      file,
      `set name "${name}" must be its topic "${data.topic}" or start with "${data.topic}-" (drills: drill-<focus>)`,
    );
    continue;
  }
  if (data.role === 'drill' && !name.endsWith('-remediation'))
    fail(file, `a drill is named drill-<focus>, or <topic>[-<point>]-remediation`);
  if (data.role !== 'practice') continue;
  if (TRANSFER_SUFFIX.test(name) !== (data.stage === 'transfer'))
    fail(
      file,
      data.stage === 'transfer'
        ? `a transfer set ends in -produktion, -transfer, -hoeren, -diktat, -dokument, -schreiben, -sprechen or -aufgabe[-<n>]`
        : `-produktion, -transfer, -hoeren, -diktat, -dokument, -schreiben, -sprechen and -aufgabe name transfer sets, but stage is "${data.stage}"`,
    );
  const taskSkill = TASK_SUFFIX_SKILL.find(([suffix]) => suffix.test(name))?.[1];
  if (taskSkill && !data.retired && (data.activity !== 'task' || data.skill !== taskSkill))
    fail(
      file,
      `a set named like "${name}" is a task: activity: task, skill: ${taskSkill} (ADR 0019)`,
    );
  if (name.endsWith('-hoeren') && !data.items.every((item) => item.type === 'audio-comprehension'))
    fail(file, `a -hoeren set holds audio-comprehension items only`);
  if (name.endsWith('-diktat') && !data.items.some((item) => item.type === 'listen'))
    fail(file, `a -diktat set holds listen items`);
}

/**
 * The manifest's `elements` list is CLOSED, and this is what closes it.
 *
 * Every artifact still carries a `topic:` back-pointer — open a drill file and it tells you what it
 * belongs to — but membership is declared by the topic, and the two directions must agree. Before
 * the manifests, a set could name a topic that never listed it and nothing anywhere noticed: the
 * probe family was found by scanning for `role: probe`, so a probe was "attached" simply by
 * existing.
 */
// A level-owned set names no topic, so no manifest may list it either: it has its own page and
// must never be embedded in lesson flow.
const listedByTopics = new Map<string, string>();
for (const [topicId, { data }] of topics) {
  const { exercises, pretest, probes } = data.elements;
  for (const id of [...exercises, ...probes, ...(pretest ? [pretest] : [])])
    listedByTopics.set(id, topicId);
}
for (const [setId, { file, data }] of exerciseSets) {
  // A retired set is served nowhere and listed by no manifest (`taskSetProblems` holds that); its
  // items are still checked below, because attempts logged against them keep resolving.
  if (isLevelOwnedRole(data.role)) {
    const lister = listedByTopics.get(setId);
    if (lister && !data.retired)
      fail(
        file,
        `a role: ${data.role} set belongs to its level, not a topic — "${lister}" must not list it in its elements`,
      );
  }
  const owner = data.topic ? topics.get(data.topic) : undefined;
  if (data.retired || isLevelOwnedRole(data.role)) {
    // listed nowhere by construction; the item checks below hold for both all the same
  } else if (!owner) {
    fail(file, `topic backref "${data.topic}" does not resolve`);
  } else if (data.role === 'probe') {
    if (!owner.data.elements.probes.includes(setId))
      fail(file, `topic "${data.topic}" does not list this probe ("${setId}") in elements.probes`);
    if (owner.data.elements.exercises.includes(setId) || owner.data.elements.pretest === setId)
      fail(
        file,
        'a role: probe set must not be listed in exercises or as the pretest — it opens the session, not the page',
      );
  } else if (
    !owner.data.elements.exercises.includes(setId) &&
    owner.data.elements.pretest !== setId
  ) {
    fail(
      file,
      `topic "${data.topic}" does not list this set ("${setId}") in its exercises or as its pretest`,
    );
  }
  if (owner?.data.elements.exercises.includes(setId) && data.role === 'pretest')
    fail(file, 'a role: pretest set must be referenced through topic.pretest, not topic.exercises');

  if (data.role === 'probe') {
    if (data.arming.length === 0)
      fail(file, 'a probe family requires at least one explicit arming item key');
    const probeFocus = data.items[0]?.focus;
    for (const key of data.arming) {
      const split = key.lastIndexOf('::');
      const sourceSetId = split < 0 ? '' : key.slice(0, split);
      const sourceItemId = split < 0 ? '' : key.slice(split + 2);
      const sourceSet = exerciseSets.get(sourceSetId)?.data;
      const sourceItem = sourceSet?.items.find((item) => item.id === sourceItemId);
      if (!sourceSet || !sourceItem) {
        const now = sourceItemId ? currentItemSetId(sourceSetId, sourceItemId) : sourceSetId;
        fail(
          file,
          now !== sourceSetId
            ? `arming key "${key}" names where the item was — it lives in "${now}" now: write "${now}::${sourceItemId}"`
            : `arming key "${key}" does not resolve to an exercise item`,
        );
        continue;
      }
      if (sourceSet.role !== 'practice' && sourceSet.role !== 'drill')
        fail(file, `arming key "${key}" points to role: ${sourceSet.role}, not practice/drill`);
      if (sourceItem.type === 'write' || sourceItem.type === 'speak')
        fail(file, `arming key "${key}" points to unverified open production`);
      if (probeFocus && sourceItem.focus !== probeFocus)
        fail(
          file,
          `arming key "${key}" carries focus "${sourceItem.focus ?? '-'}", expected "${probeFocus}"`,
        );
    }
  } else if (data.arming.length > 0) {
    fail(file, `role: ${data.role} must not declare probe arming keys`);
  }

  // The `-pretest` suffix is load-bearing, not decorative: `isPretestAttempt`
  // (src/lib/weakness.ts) reads it off the attempt's setId to keep pretests out of every
  // weakness signal, and an attempt carries no role. Checked in both directions so the
  // runtime predicate can never quietly disagree with the declared role.
  if (data.role === 'pretest' && !setId.endsWith('-pretest'))
    fail(
      file,
      `a role: pretest set must be named "<topic-id>-pretest" — the weakness signal identifies pretests by that suffix, since an attempt records no role`,
    );
  if (data.role !== 'pretest' && setId.endsWith('-pretest'))
    fail(
      file,
      `set is named "-pretest" but declares role: ${data.role} — the weakness signal would silently drop its attempts`,
    );
  // A pretest is diagnostic *generation*: at least one item must ask the learner to produce,
  // not recognise. All 96 pretest items were once `mc` — the format the pilot scores ~93% on —
  // so the diagnostic returned "you already know this" for 85% of pretests and told the lesson
  // nothing. At least one non-`mc` item keeps that from silently returning.
  if (data.role === 'pretest' && data.items.length > 0 && data.items.every((i) => i.type === 'mc'))
    fail(
      file,
      `pretest "${setId}" is all mc — a pretest is diagnostic generation, so at least one item must be non-mc (cloze/translate); the learner scores ~93% on mc and it discriminates nothing`,
    );
  if (data.stimulus) {
    const document = documents.get(data.stimulus);
    if (!document) fail(file, `stimulus "${data.stimulus}" does not resolve to content/documents`);
    else if (!isLevelOwnedRole(data.role) && document.data.topic !== data.topic)
      fail(file, `stimulus topic "${document.data.topic}" ≠ exercise topic "${data.topic}"`);
  }
  for (const item of data.items) {
    if (!item.stimulus) continue;
    const document = documents.get(item.stimulus);
    if (!document)
      fail(
        `${file} → item "${item.id}"`,
        `stimulus "${item.stimulus}" does not resolve to content/documents`,
      );
    else if (!isLevelOwnedRole(data.role) && document.data.topic !== data.topic)
      fail(
        `${file} → item "${item.id}"`,
        `stimulus topic "${document.data.topic}" ≠ exercise topic "${data.topic}"`,
      );
  }

  // A probe family's items are PARALLEL VARIANTS: different tasks, one competence.
  //
  // This is the whole basis of the retention measurement, and it is easy to get wrong in
  // a way that looks fine. `dueProbe` serves one unused variant per interval, so if the
  // variants test *different* things, the 2-day probe measures one skill, the 7-day probe
  // measures another and the 21-day probe a third. Each competence is then measured
  // exactly once, at exactly one delay — and a retention curve needs the same competence
  // at several delays. There is nothing to compare, and the number that comes out looks
  // like retention without being it.
  //
  // So every item in a probe family must carry the same `focus` and the same `outcomes`.
  // A topic with two core competences worth delayed evidence owns two families
  // (probe-<topic>-<competence>), not one family with two kinds of item in it.
  if (data.role === 'probe' && data.items.length > 0) {
    const key = (item: (typeof data.items)[number]): string =>
      `${item.focus ?? '-'} :: ${[...item.outcomes].sort().join('+')}`;
    const first = key(data.items[0]!);
    for (const item of data.items.slice(1)) {
      if (key(item) !== first)
        fail(
          `${file} → item "${item.id}"`,
          `probe variants must be parallel — same focus and same outcomes as the other ` +
            `variants ("${first}"), but this one is "${key(item)}". A family whose variants ` +
            `test different competences measures each of them once, at one interval, and can ` +
            `show no retention curve. Split it into one family per competence.`,
        );
    }

    // ...and the same item TYPE, for the same reason one step further in.
    //
    // The variants are served one per interval, so anything that differs between them is
    // confounded with the delay. A family running translate → cloze → translate asks for a
    // whole sentence at 2 days, hands the learner the sentence frame at 7, and takes it away
    // again at 21 — so the 7-day point would sit higher than the other two whatever the
    // learner remembered, and the curve would show a recovery that is pure response format.
    // The only thing allowed to vary across a probe family is the elapsed time.
    const type = data.items[0]!.type;
    for (const item of data.items.slice(1)) {
      if (item.type !== type)
        fail(
          `${file} → item "${item.id}"`,
          `probe variants must all be the same item type ("${type}"), but this one is ` +
            `"${item.type}". One variant is served per interval, so a format that changes ` +
            `between them is confounded with the delay — a cloze at 7 days scores higher than ` +
            `a translate at 2 and 21 no matter what was retained.`,
        );
    }
  }

  const itemIds = new Set<string>();
  for (const item of data.items) {
    const where = `${file} → item "${item.id}"`;
    if (itemIds.has(item.id)) fail(where, 'duplicate item id within set');
    itemIds.add(item.id);
    // Compiles, never fires on an accepted rendering, and — on a translate probe whose tag names
    // an added word — catches that insertion (packages/content/src/focus-evidence.ts).
    for (const problem of focusEvidenceProblems(item, data.role)) fail(where, problem);
    if (setId.startsWith('a1/') && item.type === 'listen' && item.focus && !item.focus_evidence)
      fail(
        where,
        'focused A1 dictation needs explicit focus_evidence; a whole-sentence miss must not be guessed as failure of its grammar tag',
      );

    switch (item.type) {
      case 'mc': {
        if (item.correct >= item.options.length)
          fail(
            where,
            `correct index ${item.correct} out of range (${item.options.length} options)`,
          );
        if (new Set(item.options).size !== item.options.length) fail(where, 'duplicate options');
        break;
      }
      case 'cloze': {
        const gaps = clozeGaps(item.text);
        if (gaps.length === 0) fail(where, 'cloze text contains no {{gaps}}');
        if (gaps.some((g) => g.length === 0)) fail(where, 'cloze gap with no answers');
        if (/\{\{|\}\}/.test(item.text.replace(/\{\{[^{}]+\}\}/g, '')))
          fail(where, 'unbalanced {{ }} braces in cloze text');
        // Gaps that together spell a word printed on the same item answer themselves: the
        // learner copies "Lena" into L – E – N – A. Every gate passed on exactly that item.
        // (scripts/giveaway-audit.ts lists the softer cases, which need reading, not a rule.)
        if (gaps.length > 1) {
          const joined = gaps.map((g) => g[0] ?? '').join('');
          const shown = [
            item.text.replace(/\{\{[^{}]+\}\}/g, ' '),
            ...Object.values(item.instruction ?? {}),
            ...Object.values(item.translation ?? {}),
          ].join(' \n ');
          const escaped = joined.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          if (joined.length >= 3 && new RegExp(`(?<!\\p{L})${escaped}(?!\\p{L})`, 'iu').test(shown))
            fail(
              where,
              `cloze gaps join to "${joined}", which is printed on the item — the item answers itself`,
            );
        }
        // A gap of three or more words is a phrase, and a gap asking for a lexical verb is a
        // choice among verbs; with nothing on screen naming either, the item grades which one
        // the author had in mind (packages/content/src/cloze-cues.ts).
        for (const problem of clozeCueProblems(item, clozeVerbs)) fail(where, problem);
        break;
      }
      case 'match': {
        const lefts = item.pairs.map((p) => p.left);
        const rights = item.pairs.map((p) => p.right);
        if (new Set(lefts).size !== lefts.length) fail(where, 'duplicate left values');
        if (new Set(rights).size !== rights.length) fail(where, 'duplicate right values');
        break;
      }
      case 'order': {
        if (item.words.length < 3) warn(where, 'order item with fewer than 3 tokens is trivial');
        break;
      }
      case 'translate': {
        if (item.answer.trim().length === 0) fail(where, 'translate answer is empty');
        const canonical = normalizeTranslation(item.answer);
        const seen = new Set<string>();
        for (const a of item.accept) {
          const n = normalizeTranslation(a);
          if (n === canonical) fail(where, `accept entry "${a}" duplicates the canonical answer`);
          if (seen.has(n)) fail(where, `duplicate accept entry "${a}"`);
          seen.add(n);
        }
        // Determinacy: if every accepted rendering pins one member of an interchangeable
        // group, the learner must be told which — or the sibling must be accepted too.
        // Which of the two is right depends on the tag, and the author decides: where the
        // connector carries the focus (verbzweit is *about* the verb staying in position 2
        // after denn) it is constrained; where it is carrier material the accept list grows.
        {
          const renderings = [item.answer, ...item.accept];
          const instruction = Object.values(item.instruction ?? {})
            .join(' ')
            .toLowerCase();
          for (const group of INTERCHANGEABLE_CONNECTORS) {
            const pinned = group.filter((c) => renderings.every((r) => introducesClause(r, c)));
            if (pinned.length !== 1) continue;
            const sibling = group.filter((c) => c !== pinned[0]);
            if (sibling.some((c) => renderings.some((r) => introducesClause(r, c)))) continue;
            // Whole word, not substring: `dennoch` contains `denn`, and a German-medium
            // instruction that happens to contain the letters would silently exempt an
            // item that still rejects the other connector.
            if (new RegExp(`\\b${pinned[0]}\\b`, 'iu').test(instruction)) continue;
            const message =
              `every accepted rendering uses "${pinned[0]}" and none uses ${sibling
                .map((c) => `"${c}"`)
                .join(' or ')}, but nothing tells the learner which to pick — ` +
              `${sibling.join('/')} renders the same prompt just as well. Either name ` +
              `"${pinned[0]}" in the instruction (when the focus is about it) or add the ` +
              `sibling rendering to accept (when it is not)`;
            fail(where, message);
            break;
          }
        }
        // key_tokens names the tokens of `answer` OR an authored accept rendering that
        // the focus tag grades. Synonymous accepted forms must be pinned too; otherwise
        // a malformed form can be forgiven as a spelling slip. A stale token still has
        // to fail the build. The existing uniqueness guard remains anchored to `answer`;
        // for an alternative-only token, its accepted rendering is the equivalent anchor.
        const renderings = [item.answer, ...item.accept].map((rendering) => ({
          rendering,
          tokens: normalizeTranslation(rendering)
            .split(/\s+/)
            .map((w) => w.replace(/[.,!?;:]+$/, '')),
        }));
        for (const t of item.key_tokens) {
          const bare = t.replace(/[.,!?;:]+$/, '');
          const counts = renderings.map(({ tokens }) =>
            tokens.reduce((count, token) => count + Number(token === bare), 0),
          );
          if (counts.every((count) => count === 0)) {
            fail(where, `key_tokens entry "${t}" does not occur in the answer or accept list`);
          }
          const repeatedAt =
            counts[0]! > 1
              ? 0
              : counts[0] === 0
                ? counts.findIndex((count, index) => index > 0 && count > 1)
                : -1;
          if (repeatedAt >= 0) {
            const n = counts[repeatedAt]!;
            // `graded` in packages/grading/src/production.ts is a Set of strings tested per token, so a
            // key token is matched by string, not by position: if it occurs twice, the focus
            // tag grades BOTH occurrences. In "Nina stellt den Stuhl neben den Schrank." the
            // second `den` is the direction case (wo-wohin), not the object article — so a
            // learner who writes `neben dem Schrank` gets logged against akkusativ-artikel,
            // and weakness-driven training then chases a confusion they do not have.
            // A false entry in the signal is worse than a missing one.
            fail(
              where,
              `key_tokens entry "${t}" occurs ${n}× in rendering ` +
                `"${renderings[repeatedAt]!.rendering}", so the focus tag grades every ` +
                `occurrence — including any that is a different decision. Rewrite the sentence ` +
                `so the graded token appears once, or pin a token that is unique.`,
            );
          }
        }
        // The exact-string counts above cannot see the grader's case machinery: a pinned
        // sentence-opener derives a lowercase twin that matches ANYWHERE, and sentence-head
        // positions match case-insensitively (packages/grading/src/production.ts). So "Nach der Arbeit
        // gehe ich nach Hause." with `Nach` pinned counted every string once and passed,
        // while the grader graded both `nach`s — and logged a zu/nach-Hause slip under the
        // dative tag. Ask the mechanism itself: in no rendering may the graded positions
        // outnumber the pins.
        if (item.key_tokens.length > 0) {
          for (const { rendering, tokens } of renderings) {
            const positions = gradedTokenPositions(rendering, {
              answer: item.answer,
              accept: item.accept,
              keyTokens: item.key_tokens,
            });
            if (positions.length > item.key_tokens.length) {
              fail(
                where,
                `key_tokens ${JSON.stringify(item.key_tokens)} grade ${positions.length} tokens ` +
                  `in rendering "${rendering}" (${positions.map((i) => tokens[i]).join(', ')}) — ` +
                  `the grader's sentence-head case fold matches more occurrences than there are ` +
                  `pins, so an unrelated error on the extra token is attributed to the focus. ` +
                  `Rewrite the rendering or pin tokens whose case twins stay unique.`,
              );
            }
            // The inverse defect: an accepted rendering with NO graded token.
            // A learner who reaches for that rendering and commits the item's signature
            // error gets `wrong` with no focus — absentGraded and misplacedGraded are
            // both false — so the confusion the item exists to measure is never logged,
            // and a one-token slip on the unpinned synonym is forgiven as spelling.
            // Every synonym that occupies the graded position must be pinned
            // (packages/grading/src/production.ts states the rule; this makes it a gate).
            if (item.focus && positions.length === 0) {
              fail(
                where,
                `rendering "${rendering}" contains no graded token — the accepted synonym ` +
                  `that carries the graded decision must join key_tokens ` +
                  `${JSON.stringify(item.key_tokens)}, or the focus tag "${item.focus}" ` +
                  `silently stops firing on this rendering.`,
              );
            }
          }
        }
        // An untagged translation still needs an explicit graded surface. `key_tokens`
        // decide which near-miss is a spelling slip even when there is deliberately no
        // confusion tag to attribute (for example the formulaic first A1 introduction).
        // Requiring a fictional focus here would turn honest language production into a
        // false grammar signal, so the absence of `focus` is not itself a warning.
        break;
      }
      case 'table': {
        let asked = 0;
        for (const row of item.rows) {
          if (row.cells.length !== item.columns.length)
            fail(
              where,
              `row "${row.label}" has ${row.cells.length} cells, expected ${item.columns.length}`,
            );
          asked += row.cells.filter((c) => !c.given).length;
          row.cells.forEach((_, i) => {
            for (const problem of cellAcceptProblems(row.cells, i, row.label))
              fail(where, `row "${row.label}": ${problem}`);
          });

          // **A trailing ellipsis in a `given` cell declares a continuation prompt.** That
          // is a contract on authors, not an inference from the rendering: `TableFill`
          // draws cells as independent `<td>`s, so nothing in the schema concatenates
          // them, and an author could otherwise use `…` as a morphological placeholder
          // (`Superlativ: am …` beside `am besten`) and trip this rule.
          //
          // What this rule does *not* do is decide the learner's reading. Shown
          // `Ich komme nicht, weil …` next to an input they cannot tell whether to restate
          // the connector, so `TableFill` grades both renderings via `acceptedCellAnswers` —
          // imported here rather than restated, so the two cannot drift about what the stub
          // handed over. Choosing a side is what failed: this item graded the connector *in*
          // at revision 1 and *out* at revision 2 and returned a false 0/3 both times.
          //
          // The rule that remains is about the **answer key**, which stays canonical: an
          // answer restating the word reads back as "…, weil weil ich heute arbeite", and it
          // is that string the learner is shown as the model answer after a miss. An author
          // who wants a pattern rather than a continuation drops the ellipsis — which the
          // failure message says, so the escape is one edit and never silent.
          for (let i = 0; i < row.cells.length - 1; i++) {
            const next = row.cells[i + 1];
            if (next.given) continue;
            const lastGiven = continuationWord(row.cells, i + 1)
              ?.replace(/[^\p{L}]/gu, '')
              .toLowerCase();
            const firstAsked = next.answer
              .trim()
              .split(/\s+/)[0]
              ?.replace(/[^\p{L}]/gu, '')
              .toLowerCase();
            if (lastGiven && lastGiven === firstAsked)
              fail(
                where,
                `row "${row.label}": the given cell ends "… ${lastGiven} …" and the graded ` +
                  `cell repeats "${firstAsked}". The stub's ellipsis asks the learner to ` +
                  `continue the sentence, so the answer must not restate the word it was ` +
                  `just handed — drop it from the answer, or drop the ellipsis from the stub`,
              );
          }
        }
        if (asked === 0) fail(where, 'table has no cells to fill in');
        break;
      }
      case 'listen': {
        if (/\d/.test(item.text))
          fail(
            where,
            'listen text contains digits — write numbers as words so audio and answer agree',
          );
        /**
         * The other half of that rule, which was missing for four years' worth of items:
         * the author is forbidden to write digits, and until now nothing told the LEARNER.
         * A dictation is scored on spelling (`normalizeDictation` keeps case and digits
         * alike), so `04879` for `null vier acht sieben neun` and `um 6 Uhr` for `um sechs
         * Uhr` are misses — and the learner who wrote the first of those reported, fairly,
         * that nothing had said so. Thirteen shipped items carried the trap.
         *
         * Cardinals only: `ein`/`eine` are articles far more often than numbers, and an
         * ordinal (`am dreißigsten Juni`) does not word-boundary-match its cardinal stem —
         * such an item still wants the clause, but a rule that guessed at ordinals would
         * fire on every participle.
         */
        if (NUMBER_WORDS.test(item.text)) {
          const instruction = item.instruction;
          const missing = (['en', 'ru', 'uk'] as const).filter(
            (lang) => !NUMBER_CLAUSE[lang].test(instruction?.[lang] ?? ''),
          );
          if (missing.length)
            fail(
              where,
              `listen text spells a number, but the ${missing.join('/')} instruction does not ` +
                `tell the learner to write numbers as words — a digit answer is then scored ` +
                `wrong for an orthography rule the item never stated`,
            );
        }
        const words = item.text.trim().split(/\s+/).length;
        if (words > 12)
          warn(
            where,
            `listen text has ${words} words — dictation beyond ~12 words overloads working memory`,
          );
        const canonical = normalizeDictation(item.text);
        const seen = new Set<string>();
        for (const a of item.accept) {
          const n = normalizeDictation(a);
          if (n === canonical) fail(where, `accept entry "${a}" duplicates the canonical text`);
          if (seen.has(n)) fail(where, `duplicate accept entry "${a}"`);
          seen.add(n);
        }
        break;
      }
      case 'write': {
        if (item.model_answer.trim().split(/\s+/).length < item.min_words)
          warn(where, 'model answer is shorter than the learner minimum');
        break;
      }
      case 'speak': {
        if (item.model_answer.trim().split(/\s+/).length < 3)
          warn(where, 'spoken model is very short; make the communicative response meaningful');
        break;
      }
      case 'audio-comprehension': {
        if (item.correct >= item.options.length)
          fail(
            where,
            `correct index ${item.correct} out of range (${item.options.length} options)`,
          );
        if (new Set(item.options).size !== item.options.length) fail(where, 'duplicate options');
        // A reviewed recording supersedes browser TTS where the build ships it. The item keeps
        // its `turns` — that is the script the recording was made from AND the TTS fallback the
        // web demo speaks — so the two must say exactly the same thing, or a learner on Pages
        // and a learner on the desktop app would be answering questions about different audio.
        // The WAV itself is checked in bundle-audio.ts, not here: content validates identically
        // in both builds, and only one of them has the file on disk. An item in a task set has
        // neither turns nor a recording of its own: the set's recording is its script
        // (`taskSetProblems`).
        if (item.recording && item.source) {
          const artifact = listeningArtifacts.get(item.recording);
          if (!artifact)
            fail(
              where,
              `recording "${item.recording}" does not resolve to content/listening/<level>/<id>.yaml`,
            );
          else {
            // A set carries no level of its own — the route reads it off the directory, as
            // the pretest/probe checks above do.
            const setLevel = setId.split('/')[0]!.toUpperCase();
            if (artifact.data.level !== setLevel)
              fail(
                where,
                `recording "${item.recording}" is ${artifact.data.level}, but the set is ${setLevel}`,
              );
            const script = JSON.stringify(
              item.source.turns.map(({ speaker, text }) => ({ speaker, text })),
            );
            const canonical = JSON.stringify(
              artifact.data.transcript.map(({ speaker, text }) => ({ speaker, text })),
            );
            if (script !== canonical)
              fail(
                where,
                `the item's turns differ from recording "${item.recording}" — revise and reapprove the artifact, never the item`,
              );
          }
        }
        break;
      }
    }
    if (!item.explain) warn(where, 'no explain text (feedback on wrong answers will be thin)');

    // An option named by position, in a list the renderer shuffles. See src/lib/option-references.ts
    // for why the rule anchors on the noun and cannot see a bare ordinal — and note the fix is to
    // rewrite the whole field, because a flagged half usually carries an unflagged bare ordinal
    // beside it ("The first option puts …; the third leaves …").
    if (SHUFFLED_OPTION_TYPES.has(item.type)) {
      const texts: [string, string][] = [];
      for (const field of ['explain', 'instruction'] as const) {
        const block = (item as Record<string, unknown>)[field];
        if (block && typeof block === 'object')
          for (const [lang, text] of Object.entries(block as Record<string, unknown>))
            if (typeof text === 'string') texts.push([`${field}.${lang}`, text]);
      }
      for (const field of ['prompt', 'question'] as const) {
        const text = (item as Record<string, unknown>)[field];
        if (typeof text === 'string') texts.push([field, text]);
      }
      for (const [field, text] of texts) {
        const phrase = positionalReference(text);
        if (phrase)
          fail(
            where,
            `${field} says "${phrase}" — options are shuffled on every render (shuffle() in ` +
              `MultipleChoice/AudioComprehension/Match), so there is no first or second option. ` +
              'Name the choice by what it contains, not by where it sits.',
          );
      }
    }
  }
}

// A document with no topic belongs to the level of the level-owned sets that use it, and only
// they may use it: an exam's newspaper article is not a lesson's.
const documentUsers = new Map<string, Array<{ setId: string; role: string }>>();
for (const [setId, { data }] of exerciseSets) {
  const ids = new Set([data.stimulus, ...data.items.map((item) => item.stimulus)]);
  for (const id of ids) {
    if (!id) continue;
    const users = documentUsers.get(id) ?? [];
    users.push({ setId, role: data.role });
    documentUsers.set(id, users);
  }
}
for (const [documentId, { file, data }] of documents) {
  if (!data.topic) {
    const users = documentUsers.get(documentId) ?? [];
    if (users.length === 0)
      fail(file, 'a document with no topic must be used by a level-owned set');
    for (const user of users) {
      if (!isLevelOwnedRole(user.role))
        fail(
          file,
          `has no topic, but "${user.setId}" (role: ${user.role}) uses it — give it a topic`,
        );
      else if (user.setId.split('/')[0]!.toUpperCase() !== data.level)
        fail(file, `level ${data.level} ≠ the level of "${user.setId}", which uses it`);
    }
    continue;
  }
  const topic = topics.get(data.topic);
  if (!topic) fail(file, `topic "${data.topic}" does not resolve`);
  else if (topic.data.level !== data.level)
    fail(file, `level ${data.level} ≠ topic level ${topic.data.level}`);
}

for (const { file, data } of wordFields.values()) {
  const topic = topics.get(data.topic);
  if (!topic) fail(file, `topic "${data.topic}" does not resolve`);
  else if (topic.data.level !== data.level)
    fail(file, `level ${data.level} ≠ topic level ${topic.data.level}`);
  for (const member of data.members) {
    if (member.kind !== 'card') continue;
    const deck = vocabFiles.get(member.ref.deck)?.data;
    if (!deck) fail(file, `card ref deck "${member.ref.deck}" does not resolve`);
    else if (!deck.entries.some((entry) => entry.de === member.ref.de))
      fail(file, `card ref "${member.ref.deck} / ${member.ref.de}" does not resolve`);
  }
}

// Reading texts: backrefs, gloss markup, question sanity
for (const [readingId, { file, data }] of readings) {
  const owner = topics.get(data.topic);
  if (!owner) {
    fail(file, `topic backref "${data.topic}" does not resolve`);
  } else if (!owner.data.elements.reading.includes(readingId)) {
    fail(
      file,
      `topic "${data.topic}" does not list this reading ("${readingId}") in its reading refs`,
    );
  }

  let glossCount = 0;
  let wordCount = 0;
  data.text.forEach((para, i) => {
    const { segments, errors: glossErrors } = parseGlosses(para);
    for (const e of glossErrors) fail(`${file} → paragraph ${i + 1}`, e);
    for (const s of segments) {
      // Letter-set checks per gloss field (en: no Cyrillic, ru: no і/ї/є/ґ,
      // uk: no ы/э/ъ/ё, de: no Cyrillic) — glosses live inside text strings,
      // where the YAML walker below cannot see them.
      if (s.kind === 'gloss')
        for (const p of langFieldProblems(s.gloss)) fail(`${file} → paragraph ${i + 1}`, p);
    }
    glossCount += segments.filter((s) => s.kind === 'gloss').length;
    // the German the learner actually reads: gloss markers flattened to their German half
    const plain = segments
      .map((s) => (s.kind === 'gloss' ? s.gloss.de : s.text))
      .join('')
      .trim();
    wordCount += plain ? plain.split(/\s+/).length : 0;
  });
  if (glossCount === 0)
    warn(file, 'reading has no [[gloss::…::…]] markers — add a few for comprehensible input');

  // The two reading kinds do different jobs, and the bounds are what keep them apart.
  // An "extensive" reader that is quizzed line by line, or glossed every other phrase, is
  // just a long intensive text — and the volume input it exists to provide never happens.
  if (data.kind === 'extensive') {
    if (wordCount < 250 || wordCount > 400)
      fail(file, `extensive reader is ${wordCount} words; the band is 250–400`);
    if (data.questions.length > 2)
      fail(
        file,
        `extensive reader has ${data.questions.length} questions; at most 2 (gist only) — ` +
          'accounting for every sentence turns reading back into a test',
      );
    // roughly one gloss per 40 words: enough to unblock, sparse enough to keep reading
    const maxGlosses = Math.ceil(wordCount / 40);
    if (glossCount > maxGlosses)
      fail(
        file,
        `extensive reader has ${glossCount} glosses for ${wordCount} words (max ~${maxGlosses}) — ` +
          'a gloss every few phrases interrupts the reading it is meant to support',
      );
  } else {
    if (data.questions.length < 2)
      fail(file, `intensive reading has ${data.questions.length} questions; 2–4 are required`);
    if (wordCount > 160) warn(file, `intensive reading is ${wordCount} words — keep these concise`);
  }

  const qIds = new Set<string>();
  for (const q of data.questions) {
    const where = `${file} → question "${q.id}"`;
    if (qIds.has(q.id)) fail(where, 'duplicate question id within reading');
    qIds.add(q.id);
    if (q.correct >= q.options.length)
      fail(where, `correct index ${q.correct} out of range (${q.options.length} options)`);
    if (new Set(q.options).size !== q.options.length) fail(where, 'duplicate options');
    if (!q.explain) warn(where, 'no explain text (feedback on wrong answers will be thin)');
  }

  // Language discipline for this reading — handled here rather than in the bulk
  // loop below, because gloss `uk` lives inside `text` strings where the YAML
  // walker cannot see it and must bridge into YAML parity in both directions:
  // any uk anywhere in the reading (YAML field or 4-field gloss) makes uk
  // required everywhere in it.
  const glossParity = glossFieldParity(data.text);
  if (glossParity.mixed)
    fail(
      file,
      `mixes ${glossParity.withUk} four-field and ${glossParity.withoutUk} three-field glosses — ` +
        'uk glosses are all-or-none per reading',
    );
  const anyUkYaml = hasUkField(data);
  if (anyUkYaml && glossParity.withUk === 0 && glossParity.withoutUk > 0)
    fail(
      file,
      `reading carries uk YAML fields but its ${glossParity.withoutUk} glosses have no uk field — ` +
        'add the fourth [[…::uk]] field to every gloss',
    );
  for (const p of langFieldProblems(data)) fail(file, p);
  for (const p of ukParityProblems(data, { forceUk: anyUkYaml || glossParity.withUk > 0 }))
    fail(file, p);
  for (const p of deParityProblems(data)) fail(file, p);
}

// Item moves (ADR 0019): a moved item lives in the set the map names, and never again where it was.
{
  const itemsBySet = new Map(
    [...exerciseSets].map(([setId, { data }]) => [
      setId,
      new Set(data.items.map((item) => item.id)),
    ]),
  );
  for (const problem of itemMoveProblems(itemsBySet, ITEM_MOVES))
    fail('src/lib/set-id-migration.ts', problem);
}

// One kind of work per set (ADR 0019): an application set holds no listening, speaking or
// document item, and a task set's items fit its skill (packages/content/src/exercise-steps.ts).
for (const problem of exerciseStepProblems(exerciseSets)) errors.push(problem);

// Task sets (ADR 0016): the ladder, the shared recording, the -aufgabe name, converted topics and
// retired sets (packages/content/src/task-sets.ts).
for (const problem of taskSetProblems({
  sets: exerciseSets,
  topics,
  recordings: listeningArtifacts,
}))
  errors.push(problem);

// Orphan exercise sets (not referenced by any topic)
for (const [setId, { file, data }] of exerciseSets) {
  if (STANDALONE_ROLES.has(data.role) || data.retired) continue; // standalone by design
  const referenced = [...topics.values()].some(
    (t) => t.data.elements.exercises.includes(setId) || t.data.elements.pretest === setId,
  );
  if (!referenced) warn(file, 'exercise set is not embedded on any topic page');
}

// Prerequisite cycles (DFS)
{
  const visiting = new Set<string>();
  const done = new Set<string>();
  const visit = (id: string, path: string[]): void => {
    if (done.has(id)) return;
    if (visiting.has(id)) {
      errors.push(`prerequisite cycle: ${[...path, id].join(' → ')}`);
      return;
    }
    visiting.add(id);
    for (const p of topics.get(id)?.data.prerequisites ?? []) {
      if (topics.has(p)) visit(p, [...path, id]);
    }
    visiting.delete(id);
    done.add(id);
  };
  for (const id of topics.keys()) visit(id, []);
}

// Atlas consistency + curriculum spine
{
  const atlasFile = join(CONTENT, 'atlas.yaml');
  const AT = 'content/atlas.yaml';
  if (!existsSync(atlasFile)) {
    fail(AT, 'missing');
  } else {
    const raw = YAML.parse(readFileSync(atlasFile, 'utf8'));
    const atlas = validateWith(atlasSchema, raw, AT);
    if (atlas) {
      // The manifests ARE the nodes now; the atlas keeps the taxonomy and the spine.
      const nodes = [...topics.values()].map((t) => t.data);
      const nodeIds = new Set(nodes.map((n) => n.id));
      const groupById = new Map(atlas.groups.map((group) => [group.id, group]));
      if (groupById.size !== atlas.groups.length) fail(AT, 'duplicate group id');
      const parentGroups = new Set(
        atlas.groups.flatMap((group) => (group.parent ? [group.parent] : [])),
      );
      for (const group of atlas.groups) {
        if (group.parent) {
          const parent = groupById.get(group.parent);
          if (!parent) fail(AT, `group "${group.id}" has unknown parent "${group.parent}"`);
          else if (parent.strand !== group.strand)
            fail(AT, `group "${group.id}" strand differs from parent "${group.parent}"`);
        }
        const seen = new Set<string>([group.id]);
        let cursor = group.parent;
        while (cursor) {
          if (seen.has(cursor)) {
            fail(AT, `group cycle includes "${cursor}"`);
            break;
          }
          seen.add(cursor);
          cursor = groupById.get(cursor)?.parent;
        }
      }
      for (const node of nodes) {
        const group = groupById.get(node.group);
        if (!group) fail(AT, `node "${node.id}" has unknown group "${node.group}"`);
        else {
          if (parentGroups.has(group.id)) fail(AT, `node "${node.id}" must belong to a leaf group`);
          if (group.strand !== node.strand)
            fail(AT, `node "${node.id}" strand differs from group "${node.group}"`);
        }
      }

      // Spine: every topic in exactly one unit; unit topics exist and match
      // the unit's level; units grouped by ascending level; the flattened
      // order never puts a topic before a prerequisite; deepens targets exist
      // and appear strictly earlier.
      const nodeById = new Map(nodes.map((n) => [n.id, n]));
      const outcomeOwner = new Map<string, string>();
      const outcomeById = new Map<string, TopicManifest['outcomes'][number]>();
      for (const node of nodes) {
        for (const outcome of node.outcomes) {
          const previous = outcomeOwner.get(outcome.id);
          if (previous)
            fail(AT, `outcome id "${outcome.id}" is used by both "${previous}" and "${node.id}"`);
          else outcomeOwner.set(outcome.id, node.id);
          outcomeById.set(outcome.id, outcome);
        }
        if (
          node.kind === 'communication' &&
          !node.outcomes.some((o) =>
            ['writing', 'spoken-production', 'spoken-interaction'].includes(o.mode),
          )
        )
          fail(AT, `communication topic "${node.id}" needs a productive or interactive outcome`);
        for (const related of node.related) {
          const other = nodeById.get(related);
          if (!other) fail(AT, `node "${node.id}" relates to unknown topic "${related}"`);
          else if (!other.related.includes(node.id))
            fail(AT, `related edge "${node.id}" ↔ "${related}" must be symmetric`);
          if (related === node.id) fail(AT, `node "${node.id}" relates to itself`);
        }
      }
      const unitIds = new Set<string>();
      const unitOf = new Map<string, string>();
      for (const unit of atlas.units) {
        if (unitIds.has(unit.id)) fail(AT, `duplicate unit id "${unit.id}"`);
        unitIds.add(unit.id);
        for (const t of unit.topics) {
          const node = nodeById.get(t);
          if (!node) {
            fail(AT, `unit "${unit.id}" lists unknown topic "${t}"`);
            continue;
          }
          const prev = unitOf.get(t);
          if (prev) fail(AT, `topic "${t}" appears in two units ("${prev}" and "${unit.id}")`);
          else unitOf.set(t, unit.id);
          if (node.level !== unit.level)
            fail(
              AT,
              `unit "${unit.id}" (${unit.level}) contains topic "${t}" of level ${node.level}`,
            );
        }
      }
      for (const node of nodes) {
        if (!unitOf.has(node.id)) fail(AT, `topic "${node.id}" is not in any unit`);
      }

      if (listeningPlan) {
        const planUnits = new Map<string, ListeningPlan['units'][number]>();
        const artifactIds = new Set<string>();
        for (const plannedUnit of listeningPlan.units) {
          if (planUnits.has(plannedUnit.unit))
            fail(LISTENING_PLAN_FILE, `duplicate unit "${plannedUnit.unit}"`);
          planUnits.set(plannedUnit.unit, plannedUnit);
          const atlasUnit = atlas.units.find((unit) => unit.id === plannedUnit.unit);
          if (!atlasUnit) {
            fail(LISTENING_PLAN_FILE, `unit "${plannedUnit.unit}" is not live in the Atlas`);
            continue;
          }
          if (atlasUnit.level !== plannedUnit.level)
            fail(LISTENING_PLAN_FILE, `unit "${plannedUnit.unit}" has the wrong level`);
          const allowedTopics = new Set(atlasUnit.topics);
          for (const artifact of plannedUnit.artifacts) {
            if (artifactIds.has(artifact.id))
              fail(LISTENING_PLAN_FILE, `duplicate artifact id "${artifact.id}"`);
            artifactIds.add(artifact.id);
            if (artifact.id !== `ls-${plannedUnit.unit}-01`)
              fail(
                LISTENING_PLAN_FILE,
                `first artifact for "${plannedUnit.unit}" must be ls-${plannedUnit.unit}-01`,
              );
            if (artifact.purpose === 'exam-practice')
              fail(
                LISTENING_PLAN_FILE,
                `artifact "${artifact.id}" is exam-practice, which only a collection may plan`,
              );
            for (const outcome of artifact.outcomes) {
              const owner = outcomeOwner.get(outcome);
              if (!owner)
                fail(
                  LISTENING_PLAN_FILE,
                  `artifact "${artifact.id}" names unknown outcome "${outcome}"`,
                );
              else if (!allowedTopics.has(owner))
                fail(
                  LISTENING_PLAN_FILE,
                  `artifact "${artifact.id}" outcome "${outcome}" belongs outside its unit`,
                );
              if (
                artifact.purpose === 'listening-outcome' &&
                outcomeById.get(outcome)?.mode !== 'listening'
              )
                fail(
                  LISTENING_PLAN_FILE,
                  `artifact "${artifact.id}" claims listening evidence for non-listening outcome "${outcome}"`,
                );
            }
          }
        }
        for (const unit of atlas.units) {
          if (!planUnits.has(unit.id))
            fail(LISTENING_PLAN_FILE, `live Atlas unit "${unit.id}" has no listening plan`);
        }
        checkListeningCollections(listeningPlan, artifactIds);
      }

      const LEVEL_ORDER: Record<string, number> = { A1: 0, A2: 1, B1: 2, B2: 3 };
      for (let i = 1; i < atlas.units.length; i++) {
        const prev = atlas.units[i - 1]!;
        const cur = atlas.units[i]!;
        if (LEVEL_ORDER[cur.level]! < LEVEL_ORDER[prev.level]!)
          fail(
            AT,
            `unit "${cur.id}" (${cur.level}) comes after ${prev.level} unit "${prev.id}" — group units by ascending level`,
          );
      }

      const spinePos = new Map(atlas.units.flatMap((u) => u.topics).map((t, i) => [t, i]));
      for (const node of nodes) {
        const at = spinePos.get(node.id);
        for (const p of node.prerequisites) {
          const pAt = spinePos.get(p);
          if (at !== undefined && pAt !== undefined && pAt > at)
            fail(AT, `spine orders "${node.id}" before its prerequisite "${p}"`);
        }
        for (const d of node.deepens) {
          if (!nodeIds.has(d)) {
            fail(AT, `node "${node.id}" deepens unknown topic "${d}"`);
            continue;
          }
          const dAt = spinePos.get(d);
          if (at !== undefined && dAt !== undefined && dAt >= at)
            fail(AT, `node "${node.id}" deepens "${d}", which must appear earlier in the spine`);
        }
      }

      for (const { file, data } of exerciseSets.values()) {
        // Checkpoints/probes/placements span the whole level, so they may reference
        // any known outcome; ordinary sets stay locked to their own topic's.
        const crossTopic = CROSS_TOPIC_ROLES.has(data.role);
        for (const item of data.items) {
          if (data.role === 'exam-practice' && !item.target_mode)
            fail(
              `${file} → item "${item.id}"`,
              'exam-practice items must declare target_mode so the skill being rehearsed is not inferred from the response widget',
            );
          for (const outcome of item.outcomes) {
            const owns = outcomeOwner.get(outcome);
            if (!owns) fail(`${file} → item "${item.id}"`, `unknown outcome "${outcome}"`);
            else if (!crossTopic && owns !== data.topic)
              fail(
                `${file} → item "${item.id}"`,
                `outcome "${outcome}" belongs to topic "${owns}"`,
              );
          }
        }
      }
      for (const { file, data } of readings.values()) {
        for (const question of data.questions) {
          for (const outcome of question.outcomes) {
            const owns = outcomeOwner.get(outcome);
            if (!owns) fail(`${file} → question "${question.id}"`, `unknown outcome "${outcome}"`);
            else if (owns !== data.topic)
              fail(
                `${file} → question "${question.id}"`,
                `outcome "${outcome}" belongs to topic "${owns}"`,
              );
          }
        }
      }

      // Every declared outcome must be measured by something the learner works through.
      //
      // An outcome nothing references can never light up on the progress page, and the
      // delayed probe on it can never arm — the topic promises a can-do the course never
      // asks for. Only practice and drill items count, plus reading questions: a pretest
      // is a guess taken *before* the lesson, and a checkpoint or probe *tests* an outcome
      // rather than teaching it, so an outcome that is only ever tested was never
      // practised. (A2 shipped four of these; A1 had none.)
      {
        const measured = new Set<string>();
        const measuredModes = new Map<string, Set<string>>();
        const rememberMode = (outcome: string, mode: string) => {
          const modes = measuredModes.get(outcome) ?? new Set<string>();
          modes.add(mode);
          measuredModes.set(outcome, modes);
        };
        for (const { data } of exerciseSets.values()) {
          if (data.role !== 'practice' && data.role !== 'drill') continue;
          for (const item of data.items)
            for (const outcome of item.outcomes) {
              measured.add(outcome);
              rememberMode(outcome, item.target_mode ?? responseModeForItem(item));
            }
        }
        for (const { data } of readings.values()) {
          for (const question of data.questions)
            for (const outcome of question.outcomes) {
              measured.add(outcome);
              rememberMode(outcome, 'reading');
            }
        }
        for (const node of nodes) {
          for (const outcome of node.outcomes) {
            if (!measured.has(outcome.id)) {
              fail(
                AT,
                `outcome "${outcome.id}" of topic "${node.id}" is measured by nothing — ` +
                  'reference it from an item in a role: practice or role: drill set, or from a ' +
                  'reading question. Pretests, checkpoints and probes do not count: an outcome ' +
                  'that is only ever tested was never practised, so it can never light up on the ' +
                  'progress page and its delayed probe can never arm.',
              );
              continue;
            }
            if (
              topics.get(node.id)?.data.level === 'A1' &&
              !measuredModes.get(outcome.id)?.has(outcome.mode)
            )
              fail(
                AT,
                `A1 outcome "${outcome.id}" claims mode "${outcome.mode}", but its real ` +
                  `practice targets only ${[...(measuredModes.get(outcome.id) ?? [])].join(', ') || 'no mode'} — ` +
                  'add a practice/drill/reading task for the claimed mode. target_mode may describe ' +
                  'the communicative target independently of the response widget.',
              );
          }
        }
      }

      // Placement sets — the entry test that lets a learner skip what they already know.
      //
      // The verdict is per TOPIC and it is one-way: a placed topic leaves the recommended
      // path and is never offered as a lesson again. The costs are asymmetric — a false
      // positive silently removes teaching the learner never sees, while a false negative
      // costs a re-read they can skip anyway — so every rule below is that asymmetry made
      // mechanical, and each is deliberately stricter than the practice equivalent.
      for (const [setId, { file, data }] of exerciseSets) {
        if (data.role !== 'placement') continue;
        const level = setId.split('/')[0]!.toUpperCase();
        const items = data.items;
        const at = (id: string) => `${file} → item "${id}"`;

        // One item, one topic. The item's score is what decides that topic's verdict, so an
        // item spanning two would count once toward each and blur both — and eleven items
        // could then "cover" twenty-two topics, hollowing out the ≥2 rule below.
        const topicOf = new Map<string, string>();
        for (const item of items) {
          const owners = [
            ...new Set(
              item.outcomes.map((o) => outcomeOwner.get(o)).filter((t): t is string => !!t),
            ),
          ];
          if (owners.length > 1) {
            fail(
              at(item.id),
              `outcomes span ${owners.length} topics (${owners.join(', ')}) — a placement item ` +
                "decides one topic's verdict, so it must reference outcomes of exactly one",
            );
            continue;
          }
          const owner = owners[0];
          if (!owner) continue; // unknown outcome — already reported by the cross-topic check
          const ownLevel = topics.get(owner)?.data.level;
          if (ownLevel && ownLevel !== level) {
            fail(
              at(item.id),
              `outcome belongs to "${owner}" (${ownLevel}), but this is the ${level} placement test`,
            );
            continue;
          }
          topicOf.set(item.id, owner);
        }

        // Every topic of the level, at least twice. One item is a coin flip, and the whole
        // per-topic design rests on this — the verdict removes a lesson permanently.
        const perTopic = new Map<string, number>();
        for (const topicId of topicOf.values())
          perTopic.set(topicId, (perTopic.get(topicId) ?? 0) + 1);
        const thin = [...topics.values()]
          .filter((t) => t.data.level === level)
          .map((t) => t.data.id)
          .sort()
          .filter((id) => (perTopic.get(id) ?? 0) < 2);
        if (thin.length)
          fail(
            file,
            `${thin.length} ${level} topic(s) carry fewer than 2 placement items ` +
              `(${thin.map((id) => `${id}: ${perTopic.get(id) ?? 0}`).join(', ')}) — one item is a ` +
              'coin flip, and a topic this test passes is never taught again',
          );

        // Same denominator rule as the practice item mix above, and for the same reason: these
        // ratios are about written formats, so a listening item belongs on neither side. Only
        // the two ratios use it — every other check here counts all placement items.
        const written = items.filter((i) => i.type !== 'audio-comprehension');
        const count = (t: string) => written.filter((i) => i.type === t).length;
        const selection = count('mc') + count('match') + count('order');
        if (count('mc') * 100 > written.length * MAX_PLACEMENT_MC_PERCENT)
          fail(
            file,
            `${count('mc')} of ${written.length} written placement items are mc ` +
              `(${Math.round((100 * count('mc')) / written.length)}%, cap ${MAX_PLACEMENT_MC_PERCENT}%) — ` +
              "stricter than practice's third on purpose: this decides what the learner never sees again",
          );
        if (selection * 100 > written.length * MAX_PLACEMENT_SELECTION_PERCENT)
          fail(
            file,
            `${selection} of ${written.length} written placement items are mc/match/order ` +
              `(${Math.round((100 * selection) / written.length)}%, cap ${MAX_PLACEMENT_SELECTION_PERCENT}%) — ` +
              'the learner picks from what is on screen, and recognition is exactly what a ' +
              'placement test must not mistake for knowledge',
          );

        // Open production is never verified, so it can never score. An unscorable item in a
        // topic's set would sit permanently unanswered, and "every item answered" is half of
        // the pass condition — so a single `write` would make that topic unplaceable.
        const unscorable = items.filter((i) => i.type === 'write' || i.type === 'speak');
        if (unscorable.length)
          fail(
            file,
            `${unscorable.length} write/speak item(s) (${unscorable.map((i) => i.id).join(', ')}) — ` +
              'open production is never scored, so it cannot decide a placement verdict',
          );

        // At least one item the learner has to *hear*. Rules above already force most of the
        // set to be produced rather than picked, but nothing there stops a placement test
        // from being read end to end — and placing a learner out of the listening topics on
        // written evidence alone is exactly the false positive this design fears most.
        // Prefer `audio-comprehension`: it visibly becomes reading where audio is
        // unavailable, whereas `listen` needs a German voice to be answerable at all.
        if (!items.some((i) => responseModeForItem(i) === 'listening'))
          fail(
            file,
            'no listening item — a placement test read end to end certifies reading only, ' +
              'and would place the learner out of the listening topics on written evidence',
          );

        const unexplained = items.filter((i) => !i.explain);
        if (unexplained.length)
          fail(
            file,
            `${unexplained.length} item(s) without explain (${unexplained.map((i) => i.id).join(', ')}) — ` +
              'the results screen is the one place a learner who places out ever meets this material',
          );
      }

      // A level-owned set sits at the end of its level (ADR 0014): it may use every tag the level
      // introduces, and nothing a later level does.
      const levelEnd = new Map<string, number>();
      for (const node of nodes) {
        const at = spinePos.get(node.id);
        if (at !== undefined)
          levelEnd.set(node.level, Math.max(levelEnd.get(node.level) ?? -1, at));
      }
      for (const [setId, { file, data }] of exerciseSets) {
        const ownerAt = data.topic
          ? spinePos.get(data.topic)
          : levelEnd.get(setId.split('/')[0]!.toUpperCase());
        for (const item of data.items) {
          if (!item.focus) continue;
          // An allowlist, not a lookup. A tag missing from the table used to be silently
          // exempt from the spine check — which is exactly backwards, since a tag nobody
          // registered is the one most likely to be a typo or an undeclared new confusion.
          // (`haben-wendungen` had been escaping this way.) The table is also the canonical
          // focus-tag list in docs/authoring/focus-tags.md, so the two cannot drift apart unnoticed.
          const intro = focusIntroducedBy[item.focus];
          if (!intro) {
            fail(
              `${file} → item "${item.id}"`,
              `focus "${item.focus}" is not in the focus-tag table — add it to docs/authoring/focus-tags.md ` +
                'and to focusIntroducedBy in packages/content/src/focus-tags.ts, naming the topic that introduces it — ' +
                'tests/focus-tags.test.ts holds the two equal, so one without the other fails too',
            );
            continue;
          }
          const introAt = spinePos.get(intro);
          if (!item.preview && ownerAt !== undefined && introAt !== undefined && introAt > ownerAt)
            fail(
              `${file} → item "${item.id}"`,
              `focus "${item.focus}" is introduced later by "${intro}"; move it or declare preview: true`,
            );
        }
      }

      // A `deepens` edge must be one the training loop can act on.
      //
      // The edge has exactly one runtime channel, and it is the focus tag. Weakness is
      // aggregated per tag and is blind to the topic an attempt came from
      // (`focusStats` in src/lib/weakness.ts keys only by `a.focus`), so an error in a
      // deepening topic marks that confusion weak across the whole course; mixed
      // training's second band then pulls every item carrying it out of the entire
      // eligible pool — the base topic's practice and drill sets among them
      // (`buildSession` in src/lib/training.ts). That, and nothing else, is what makes a
      // spiral revisit resurface its base. No other code reads `deepens`.
      //
      // So an edge whose two ends share no focus tag can resurface nothing. It renders in
      // the relations pane and the spiral it claims to build does not exist. The base side
      // counts only trainable roles — practice and drill are the only sets buildSession may
      // draw from (`eligibleTrainingSets`) — while the deepening side counts every role,
      // because an error anywhere in the topic, a pretest included, feeds weakness.
      const TRAINABLE_ROLES = new Set(['practice', 'drill']);
      const focusOfTopic = new Map<string, Set<string>>();
      const trainableFocusOfTopic = new Map<string, Set<string>>();
      const remember = (m: Map<string, Set<string>>, topic: string, focus: string) => {
        const tags = m.get(topic);
        if (tags) tags.add(focus);
        else m.set(topic, new Set([focus]));
      };
      for (const { data } of exerciseSets.values()) {
        const owner = data.topic;
        if (!owner) continue;
        for (const item of data.items) {
          if (!item.focus) continue;
          remember(focusOfTopic, owner, item.focus);
          if (TRAINABLE_ROLES.has(data.role)) remember(trainableFocusOfTopic, owner, item.focus);
        }
      }
      for (const node of nodes) {
        for (const base of node.deepens) {
          if (!nodeIds.has(base)) continue; // unknown target — already reported above
          const mine = focusOfTopic.get(node.id) ?? new Set<string>();
          const theirs = trainableFocusOfTopic.get(base) ?? new Set<string>();
          if (![...mine].some((focus) => theirs.has(focus)))
            fail(
              AT,
              `node "${node.id}" deepens "${base}", but no focus tag of "${node.id}" is drilled by a ` +
                `practice or drill item of "${base}" — an error in "${node.id}" could never resurface a ` +
                `"${base}" item, which is the whole runtime meaning of the edge. Tag an item of ` +
                `"${node.id}" with one of the base's confusions, or drop the edge`,
            );
        }
      }

      // Language discipline: letter sets over the whole file; uk parity per
      // node/group/unit (not per file), so translating one topic's outcomes
      // does not demand the entire atlas in the same change.
      for (const p of langFieldProblems(atlas)) fail(AT, p);
      for (const group of atlas.groups)
        for (const p of ukParityProblems(group)) fail(AT, `group "${group.id}": ${p}`);
      for (const node of nodes)
        for (const p of ukParityProblems(node)) fail(AT, `node "${node.id}": ${p}`);
      for (const unit of atlas.units)
        for (const p of ukParityProblems(unit)) fail(AT, `unit "${unit.id}": ${p}`);
      for (const p of deParityProblems(atlas)) fail(AT, p);
    }
  }
}

// ---------------------------------------------------------------------------
// Language discipline: letter-set purity and uk/de parity (packages/schema/src/langcheck.ts)
// ---------------------------------------------------------------------------

/**
 * A collection is an exercise set that owns its recordings. Every check here keeps the plan
 * answerable against the set: the recordings cover each audio item exactly once, the items that
 * share a recording share its script, and the plan's outcomes and speaker count are the items'.
 */
function checkListeningCollections(plan: ListeningPlan, artifactIds: Set<string>): void {
  const seen = new Set<string>();
  for (const collection of plan.collections) {
    const where = `${LISTENING_PLAN_FILE} → collection "${collection.collection}"`;
    if (seen.has(collection.collection)) fail(where, 'duplicate collection');
    seen.add(collection.collection);
    const set = exerciseSets.get(`${collection.level.toLowerCase()}/${collection.collection}`);
    if (!set) {
      fail(
        where,
        `no exercise set content/exercises/${collection.level.toLowerCase()}/${collection.collection}.yaml`,
      );
      continue;
    }
    const audioItems = new Map(
      set.data.items.flatMap((item) =>
        item.type === 'audio-comprehension' ? [[item.id, item] as const] : [],
      ),
    );
    const served = new Set<string>();
    // A set named after its unit shares the unit's prefix, so its numbers continue after the
    // unit's own recordings rather than colliding with them.
    const prefix = `ls-${collection.collection}-`;
    const unitOwned = plan.units
      .flatMap((unit) => unit.artifacts)
      .filter((artifact) => artifact.id.startsWith(prefix)).length;
    collection.artifacts.forEach((artifact, index) => {
      const at = `${where} → artifact "${artifact.id}"`;
      if (artifactIds.has(artifact.id)) fail(at, 'duplicate artifact id');
      artifactIds.add(artifact.id);
      const expected = `${prefix}${String(unitOwned + index + 1).padStart(2, '0')}`;
      if (artifact.id !== expected) fail(at, `must be ${expected}, in the order the set plays it`);
      if (artifact.purpose === 'exam-practice' && set.data.role !== 'exam-practice')
        fail(at, `exam-practice needs a set whose role is exam-practice, not ${set.data.role}`);
      const items = artifact.serves.flatMap((id) => {
        const item = audioItems.get(id);
        if (!item) fail(at, `serves "${id}", which is no audio-comprehension item of the set`);
        else if (served.has(id)) fail(at, `serves "${id}", which another recording already serves`);
        served.add(id);
        return item ? [item] : [];
      });
      const [first] = items;
      if (!first) return;
      // A task set's items carry no script: they all play the set's recording, which is theirs.
      const setRecording = isTaskSet(set.data)
        ? listeningArtifacts.get(set.data.recording!)?.data.transcript
        : undefined;
      const turns = (item: typeof first) => item.source?.turns ?? setRecording ?? [];
      const script = (item: typeof first) =>
        JSON.stringify(turns(item).map(({ speaker, text }) => ({ speaker, text })));
      for (const item of items.slice(1))
        if (script(item) !== script(first))
          fail(at, `"${item.id}" and "${first.id}" are one recording but differ in their turns`);
      for (const item of items) {
        const plays = item.recording ?? set.data.recording;
        if (plays && plays !== artifact.id)
          fail(at, `"${item.id}" plays recording "${plays}", not this one`);
      }
      const outcomes = new Set(items.flatMap((item) => item.outcomes));
      if (
        outcomes.size !== artifact.outcomes.length ||
        artifact.outcomes.some((outcome) => !outcomes.has(outcome))
      )
        fail(at, `outcomes must be its items' outcomes: ${[...outcomes].join(', ')}`);
      if (artifact.questions !== items.length)
        fail(at, `questions is ${artifact.questions}, but it serves ${items.length} items`);
      const speakers = new Set(turns(first).map((turn) => turn.speaker)).size;
      if (speakers < artifact.speakers.min || speakers > artifact.speakers.max)
        fail(
          at,
          `the script has ${speakers} speakers, outside ${artifact.speakers.min}–${artifact.speakers.max}`,
        );
    });
    for (const id of audioItems.keys())
      if (!served.has(id)) fail(where, `audio-comprehension item "${id}" has no planned recording`);
  }
}

/**
 * Letter sets and parity for one YAML/frontmatter tree. `deParity: false`
 * exempts content/reference-data: its referenceExampleSchema records
 * (de/en/ru, optionally uk) are German example sentences with translations —
 * the `de` is German *content*, not a bilingual explanation half — and they
 * legitimately sit beside de-less bilingual `meaning` records, which is the
 * one false positive of deParityProblems' structural shape test. uk parity
 * still applies: the example schema carries a `uk` slot exactly so a
 * translated reference file can satisfy it.
 *
 * Readings are handled inside the reading loop above, where 4-field glosses
 * (invisible to the YAML walker) bridge into uk parity. Atlas is handled in
 * the atlas block, where uk parity is per node/group/unit. Topics and
 * discovery pieces are handled by checkMdxLangDiscipline below, where
 * frontmatter and body bridge into one parity scope.
 */
function checkLangDiscipline(file: string, data: unknown, opts: { deParity?: boolean } = {}): void {
  for (const p of langFieldProblems(data)) fail(file, p);
  for (const p of ukParityProblems(data)) fail(file, p);
  if (opts.deParity ?? true) for (const p of deParityProblems(data)) fail(file, p);
}

for (const { file, data } of vocabFiles.values()) checkLangDiscipline(file, data);
for (const { file, data } of musterFiles.values()) checkLangDiscipline(file, data);
for (const { file, data } of exerciseSets.values()) checkLangDiscipline(file, data);
for (const { file, data } of documents.values()) checkLangDiscipline(file, data);
for (const { file, data } of wordFields.values()) checkLangDiscipline(file, data);
// A network's example records contain German source sentences beside their
// translations. Structurally those look like German-medium explanation records,
// but `de` is content here, not a language-mode half. EN/RU/UK parity still
// applies; German explanations remain optional for this reference layer.
for (const { file, data } of wortnetze.values())
  checkLangDiscipline(file, data, { deParity: false });
for (const { file, data } of references.values())
  checkLangDiscipline(file, data, { deParity: false });

/**
 * MDX files: frontmatter and body are ONE parity scope — the contract is per
 * file ("any uk in a file means every ru-bearing field in that file carries
 * uk", docs/adrs/0005-explanation-languages.md), and the frontmatter/body split must not open a
 * hole in it. So uk on either side forces parity on both — the same bridge as
 * reading glosses ↔ YAML above: `title_uk` alone demands a <Uk> half in every
 * <Bilingual> block, and a <Uk> block alone demands `title_uk`. Otherwise a
 * wave could translate the title, skip the article, and both validate and be
 * counted as translated by the Über figure. Balance stays a warning for topic
 * bodies and an error for discovery pieces — the pre-existing <En> contract.
 */
function checkMdxLangDiscipline(
  file: string,
  data: unknown,
  body: string,
  balance: (file: string, msg: string) => void,
  // A topic is TWO files, and the parity scope spans them: `title_uk` in the manifest still
  // demands a `<Uk>` half in every `<Bilingual>` block of the article beside it, and vice versa.
  // Only the file a finding is *reported against* differs — a prose defect must name the prose.
  bodyFile: string = file,
): void {
  for (const p of langFieldProblems(data)) fail(file, p);
  for (const p of ukParityProblems(data, { forceUk: body.includes('<Uk>') })) fail(file, p);
  // Both bridges, both ways. `de` had neither until the first content to use it
  // (content/discovery/b1/sonntagsruhe.mdx) was written to look for exactly this: a file
  // could carry `summary.de` with a wholly English article, or German article halves under
  // an English summary card, and validate said nothing — while the comment above and
  // docs/adrs/0005-explanation-languages.md both claimed frontmatter and body were ONE parity scope. They were,
  // for uk alone.
  // A German-first article (ADR 0005) carries German as its body rather than in <De> halves,
  // and that is the same promise to the manifest: its `de` fields stay all-or-none.
  const germanFirst = isGermanFirst(body);
  const bodyHasDe = body.includes('<De>') || germanFirst;
  for (const p of deParityProblems(data, { forceDe: bodyHasDe })) fail(file, p);
  const report = mdxLangProblems(body, {
    forceUk: hasUkField(data),
    forceDe: hasDeExplanation(data),
  });
  for (const p of report.balance) balance(bodyFile, p);
  for (const p of report.letters) fail(bodyFile, p);
  for (const p of report.parity) fail(bodyFile, p);
  // Prose shape is not a language question, but it rides the same body scan.
  // Unlike `<En>` balance it has no topics-warn/discovery-fail split: a
  // paragraph too big to read is the same defect wherever it is authored.
  for (const p of proseShapeProblems(body)) fail(bodyFile, p);
  if (germanFirst) for (const p of germanFirstTopicProblems(body)) fail(bodyFile, p);
}

for (const { file, article, data, body } of topics.values())
  checkMdxLangDiscipline(file, data, body, warn, article);
// An inline <Siehe> link renders whether or not its target exists; only this check sees a
// topic that was renamed or a heading whose wording changed under it.
{
  const bodies = new Map(
    [...topics.values()].map((t) => [`${t.data.level.toLowerCase()}/${t.data.id}`, t.body]),
  );
  const targets = {
    topicBody: (key: string) => bodies.get(key),
    referenzPage: (id: string) => existsSync(join(ROOT, 'src', 'pages', 'referenz', `${id}.astro`)),
  };
  for (const { article, body } of topics.values())
    for (const p of sieheProblems(body, targets)) fail(article, p);
  // The rule pages name the headings that teach each rule by the same target form.
  for (const { file, data } of references.values())
    if ('sections' in data && data.id !== 'briefe')
      for (const section of data.sections)
        for (const to of section.articles)
          for (const p of sieheProblems(`<Siehe to="${to}">`, targets)) fail(file, p);
}
// Every article from B1 on is German-first (ADR 0005): German body, each section closed by
// <Translation> and <Erklaerung>. Until a file uses the fold, germanFirstTopicProblems never sees
// it — so the level itself is the trigger, and a new B1 or B2 article written in <Bilingual>
// halves fails here.
for (const { article, data, body } of topics.values())
  if ((data.level === 'B1' || data.level === 'B2') && !isGermanFirst(body))
    fail(
      article,
      `a ${data.level} article is German-first (ADR 0005): German body, each section closed by <Translation> then <Erklaerung> — not <Bilingual> halves`,
    );
for (const { file, data, body } of discoveries.values())
  checkMdxLangDiscipline(file, data, body, fail);

/**
 * `## Erklärung` must split into `### German subsections`, one per named confusion — CLAUDE.md
 * states it as an imperative, and until now nothing checked it. `packages/content/src/prose-shape.ts` says why
 * it left the question alone: whether a heading *names a confusion* is a judgement about meaning
 * and stays with the author. But the mechanical half — is there a `### ` in there at all — is not
 * a judgement, and twenty of forty-nine articles have none.
 *
 * It matters beyond tidiness. The heading is the only addressable place a structure is explained:
 * an inventory row names a confusion, and without a subsection there is nowhere for it, for a
 * cross-link or for the console's Struktur page to point at except the whole article.
 *
 * A WARNING, not a failure. Twenty existing articles would turn the gate red for prose written
 * before the rule was enforced, which would make `bun run validate` something to work around
 * rather than something to pass. The console flags them per topic and the backlog holds the work.
 */
for (const { article, body } of topics.values()) {
  const headings = [...body.matchAll(/^(#{2,3})\s+(.+?)\s*$/gm)].map((m) => ({
    depth: m[1]!.length,
    text: m[2]!.trim(),
  }));
  let inside = false;
  let subsections = 0;
  let hasErklaerung = false;
  for (const h of headings) {
    if (h.depth === 2) {
      inside = h.text.startsWith('Erklärung');
      if (inside) hasErklaerung = true;
    } else if (inside) subsections += 1;
  }
  if (hasErklaerung && subsections === 0)
    warn(
      article,
      '## Erklärung has no ### subsections — the confusions it teaches have no addressable anchor (CLAUDE.md: one subsection per named confusion)',
    );
}

// ---------------------------------------------------------------------------
// Grading decisions: a committed linguistic ruling must stay true
// ---------------------------------------------------------------------------

/**
 * `data/grading-decisions.yaml` is the committed memory of the audit's
 * grading-review queue (see CLAUDE.md). Two of its claims are machine-checkable
 * and enforced here via `checkGradingDecisions` (`packages/content/src/grading-decisions.ts`):
 * a decision's item ref must exist (hard fail), and an `accept`-ruled rendering
 * must pass today's grader (hard fail) — an accepted rendering the scorer still
 * rejects is a stale claim, and the queue it was meant to drain would refill.
 *
 * `constrain` and `confirm` have no machine-checkable semantics: whether an
 * `instruction` really pins the target, or a rejection was linguistically right,
 * is a judgement about meaning — on the author. And whether a ruling still
 * matches a *queueable* rendering is snapshot-relative, so that half of orphan
 * detection lives in the audit; here, an item that is no longer a graded
 * translate item warns rather than fails.
 */
{
  let ruled = false;
  try {
    const decisions = loadGradingDecisions(ROOT);
    ruled = true;
    const checked = checkGradingDecisions(decisions, (ref) => {
      const at = ref.lastIndexOf(':');
      if (at <= 0) return undefined;
      const item = exerciseSets
        .get(ref.slice(0, at))
        ?.data.items.find((candidate) => candidate.id === ref.slice(at + 1));
      if (!item) return undefined;
      return item.type === 'translate'
        ? {
            type: item.type,
            answer: item.answer,
            accept: item.accept,
            focus: item.focus,
            keyTokens: item.key_tokens,
          }
        : { type: item.type };
    });
    for (const message of checked.errors) fail(GRADING_DECISIONS_FILE, message);
    for (const message of checked.warnings) warn(GRADING_DECISIONS_FILE, message);
    // A ruling is matched against attempts filed at the item's current location, so it names
    // that location too (ADR 0019).
    for (const decision of decisions) {
      const at = decision.item.lastIndexOf(':');
      if (at <= 0) continue;
      const setId = decision.item.slice(0, at).replace(/:$/, '');
      const itemId = decision.item.slice(at + 1);
      const now = currentItemSetId(setId, itemId);
      if (now !== setId)
        fail(
          GRADING_DECISIONS_FILE,
          `${decision.item} ("${decision.given}"): the item moved to "${now}" — the ruling names its current location, ${now}:${itemId}`,
        );
    }
  } catch (e) {
    if (!ruled) fail(GRADING_DECISIONS_FILE, `parse error: ${e instanceof Error ? e.message : e}`);
    else throw e;
  }
}

// ---------------------------------------------------------------------------
// Wortliste: a "~" (taught as grammar, no flashcard) must be earned
// ---------------------------------------------------------------------------

/**
 * A `~` in a Wortliste manifest counts toward the coverage figure the Über page
 * publishes. It used to be a self-certification — the manifest asserted the course
 * taught the word, and nothing checked. Nine marks turned out to be false, so the
 * claim is now measured: goetheCoverage() demotes a `~` word the taught surface
 * does not contain, and the build stops here rather than shipping the number.
 */
for (const level of MEASURED_LEVELS) {
  if (!hasManifest(level, ROOT)) continue;
  const { unearned } = goetheCoverage(level, ROOT);
  for (const word of unearned) {
    fail(
      `data/goethe-${level.toLowerCase()}-wortliste.txt`,
      `"~${word}" claims the course teaches ${word} as grammar, but no topic article ` +
        `(outside its En/Ru blocks), reading or practice/drill item contains it. ` +
        `Teach it, or drop the "~" and give it a flashcard.`,
    );
  }
}
const a1Boundary = goetheCoverage('A1', ROOT);
for (const word of a1Boundary.late) {
  fail(
    'data/goethe-a1-wortliste.txt',
    `"${word}" is covered only by a deck above A1 — A1 completion is a level-boundary claim`,
  );
}

// Leben in Deutschland (ADR 0009): the official bank exactly as imported — counts, ids, image
// bytes — and every question placed in exactly one topic, with language discipline on the notes.
for (const problem of lidProblems(ROOT)) errors.push(problem);

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

console.log(
  `Validated ${topics.size} topics, ${vocabFiles.size} vocab files, ${musterFiles.size} Muster decks, ${exerciseSets.size} exercise sets, ${readings.size} reading texts, ${documents.size} documents, ${wordFields.size} word fields, ${wortnetze.size} word networks, ${discoveries.size} discovery pieces, ${references.size} references.`,
);
if (warnings.length) {
  console.log(`\n⚠ ${warnings.length} warning(s):`);
  for (const w of warnings) console.log(`  ${w}`);
}
if (errors.length) {
  console.error(`\n✗ ${errors.length} error(s):`);
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log('✓ content is valid');
