# Deutsch-Atlas system overview

This document is the stable map of the implemented system. It explains where contracts live and
how data moves through the product. It deliberately does not repeat the authoring rules in
[`CLAUDE.md`](../CLAUDE.md), which remains authoritative for language, pedagogy and content
quality.

## System boundary

Deutsch-Atlas is a local-first Astro application whose source content is part of the repository.
Astro renders the textbook and reference surfaces; React islands provide stateful exercises,
sessions, flashcards and progress views. A thin Tauri shell adds desktop filesystem integration
without changing the learning model.

Redaktion is a separate React/Tauri workbench for that same repository. Its webview has no direct
filesystem or shell authority: a compiled Bun sidecar loads `@da/content`, watches the selected
checkout and accepts the narrow read, revision-checked save and validation contract in
[ADR 0012](adrs/0012-editorial-tools-and-the-tonwerk-studio.md). Browser development implements the
same `CorpusClient` through Vite middleware. Neither transport creates a second content store.

Editorial MDX preview crosses that boundary as data, never executable code. `@da/content/preview`
parses the in-memory buffer into a serializable allowlisted tree, selects exactly one authored
`En`/`Ru`/`Uk`/`De` half and turns expressions, raw HTML and unknown components into visible
diagnostics. Known figure imports are recognised by spelling but never resolved or executed.
`@da/renderers` renders the tree and disclosed exercise metadata without learner storage or
progress effects. Both Vite and the Bun sidecar expose the same `renderSource` request.

Tonwerk is the third application and the only one that is not a repository reader. It is a React app
served by, and talking exclusively to, a local Python engine (`atlas-listening`) on `127.0.0.1`,
authenticated by a bearer token minted per run and never written to disk. A Tauri shell in
`apps/tonwerk/src-tauri/` starts that engine from the checkout and hands the token to its window;
browser mode trades a single-use launch code for it. It opens no files and
imports nothing from the workspace except the Scene v1 contract in `@da/schema`; the engine owns the
database, the models, the renders and the publish path. It is the studio's only interface.

There is no server-side learner model. Content is build-time data; learner state belongs to a local
profile and can be exported as a backward-compatible snapshot. An optional account adds a cloud copy
of that snapshot and nothing else — the server has never parsed one.

## Content pipeline

```text
content YAML / MDX
        │
        ├── src/content.config.ts ── Astro collections ── pages and components
        │
        └── scripts/validate.ts ─── schemas + cross-file invariants
                         │
                         └── bun run validate / test / check / build
```

`packages/schema/src/index.ts` is the source of truth for content shapes. Astro collection loading proves
that individual records conform; `scripts/validate.ts` enforces relationships that schemas cannot
see, including identity/filename parity, curriculum ownership, unresolved references, language
parity, outcome measurement and canonical relation uniqueness.

The principal sources are:

- `content/topics/`: curriculum articles and their owned artifact references;
- `content/vocab/`: canonical flashcard entries;
- `content/exercises/`: pretests, practice, drills, checkpoints, delayed probes, level
  placement tests and non-trainable exam-practice sets;
- `content/reading/` and `content/documents/`: comprehensible input and reusable stimuli;
- `content/listening/`: committed audio stimuli with exact transcripts and provenance;
- `content/atlas.yaml`: graph relationships, outcomes and ordered curriculum spine;
- `content/wortfelder/`: topical lexical overlays;
- `content/wortnetze/`: cross-topic word families and meaning contrasts;
- `content/reference-data/` and `content/discovery/`: canonical lookup data and optional editorial
  material.

## Stable identities

Persisted identities are contracts, not display text:

- a topic is identified by its topic `id`;
- an outcome by its atlas outcome `id`;
- an exercise attempt by `(set-id, item-id, revision)`;
- a vocabulary card by its existing deck/headword/direction identity;
- a Wortnetz and its members by stable local ids.

Exercise `revision` changes only when the prompt, accepted answer, scoring contract, outcomes or
focus semantics change. Historical attempts retain their original result and revision. Wortnetze
may refer to an existing `{deck, de}` card but never create or rename cards automatically.
Receptive-only members have no mastery identity.

## Curriculum and learning flow

`packages/content/src/curriculum.ts` loads the atlas graph and ordered spine. Prerequisites block automatic
selection; `deepens` and shared focus tags reactivate earlier knowledge without duplicating a
lesson. Navigation is soft: the system recommends a next step but does not prevent deliberate
exploration.

The spine orders **topics**; `data/grammar-inventory.yaml` describes the **grammar** the topics
teach, and the two are deliberately separate dimensions. Each inventory row carries a `track`, a
`strand` (one of ten grammatical systems), a `level: {reception, production}` pair — the published standards are
reception standards and this is a production course, so one number could not hold both — `deepens:`
edges naming the rows it is the deeper pass over, and `claims:` citations into
`data/strukturenlisten/`, the external inventories the denominator is measured against
([ADR 0004](adrs/0004-completeness-is-evidence-contracts.md)). Grammar uses a dedicated A1–C2 CEFR contract;
this does not extend the levels the learner runtime publishes. The explicit track catalog supplies
the stable rows of Redaktion's Grammatikatlas. Nothing in the learner runtime reads any of it: the
fields exist so the curriculum can be audited along the language's own axes rather than only along
the spine, which is what Redaktion renders and what `scripts/structures.ts` and
`scripts/grammar-depth.ts` measure.

A normal learning cycle combines:

1. a pretest that samples prior knowledge without teaching credit;
2. an article and comprehensible input;
3. controlled retrieval and fresh-context production;
4. mixed training across eligible topics;
5. an optional level checkpoint;
6. novel 2/7/21-day probes of one competence per family.

A learner who does not start from zero may take the level's placement test first. It decides per
topic rather than per level, and a passed topic leaves the recommended path without being taught.
`src/lib/placement.ts` owns that rule; `getPlacements()` discovers the sets by role, so a new
level's entry test is content rather than code.

`src/lib/training.ts` builds interleaved sessions. `src/lib/decks.ts` owns the SRS queue rule and
daily new-card budget. `src/lib/probes.ts` derives delayed-probe state from attempts; probe state is
not stored separately. Every probe family authors exact `setId::itemId` arming keys; outcome,
topic, reading and pretest activity cannot arm it implicitly.

`/pruefung/<level>` is a separate exam-practice surface. Its attempts are retained, but the role is
excluded from mixed training and does not grant mastery. The page arranges its sets by Übungssatz,
Modul and Teil, read off the set and item ids (`src/lib/exam-practice.ts`), with one module open at
a time. Item-scoped `stimulus` references override
set-scoped documents, and the `form` item keeps stable field ids plus per-field scoring.

## Evidence model

Exercise roles and response modes prevent presentation from masquerading as evidence.
Automatically scored retrieval and comprehension can contribute verified evidence. Open writing
and speaking are logged as visible, unverified practice and never raise accuracy or mastery.
Self-assessed speech is therefore useful activity, not a correctness measurement.

`target_mode` records the CEFR skill an item practises independently of the actual response widget.
Focused free-typed tasks may carry `focus_evidence` response predicates. Where an item declares
them, the attempt carries an explicit `retained`, `failed` or `unknown` verdict and that verdict
decides attribution — an unmatched whole-sentence error is not guessed into the weakness signal.
Where an item declares none, the attempt carries no verdict and attribution stays as it was
(`key_tokens` for `translate`, `dictationSlip` for `listen`); where it does, a `failed` match wins
even over a dictation slip. A `translate` probe whose tag names an *added* word must declare them,
because no pin can attribute an insertion and the probe table would read it as retained
([item-authoring](authoring/item-authoring.md#focus-evidence-predicates)). Predicates are **additive on purpose**:
silencing every unmatched free-typed miss corpus-wide was measured against the learner's log and
inverts the signal rather than gapping it (backlog P12-6). Checkpoint scores exclude both open writing and speech while their attempts still count as
coverage.

`src/lib/mastery.ts` derives topic evidence and mastery. `src/lib/weakness.ts` aggregates
focus-tag errors. High recognition or ordering scores do not override weak productive evidence;
the progress audit is the decision surface for remediation.

Topic-owned teaching sets follow the learning-activity contract in [ADR
0002](adrs/0002-topic-manifests-and-learning-activities.md). `role` controls runtime/evidence semantics;
`stage` states scaffold, fade or transfer intent; `activity` states purpose (`core`, `extension`,
`application`, `task`, `remediation`); and the graph derives medium (`mixed`, `listening`, `document`). Every
topic has exactly one 8–15-item core matching `primary_practice` and at least one productive
application. The learner page shows the same steps on every topic ([ADR
0019](adrs/0019-a-topics-exercises-are-three-steps.md)): Üben (`core`, `extension`), Anwenden
(`application`), Aufgaben (`task`, by `skill`), and the `remediation` drills last — as one path with a step header and one set on screen ([ADR 0020](adrs/0020-a-topics-exercises-are-one-path.md)). `bun run activity:audit` is the inventory; item-mix validation remains per topic.

A passed placement is a third evidence class. It is real evidence and it removes a topic from the
recommended path, but it is not a measurement of mastery and never raises the measured tier — a
placement set belongs to no topic, so topic tier derivation cannot observe it at all. Navigation
and the badge deliberately answer different questions.

Opening a reading, reference page, Wortfeld or Wortnetz creates neither mastery nor review debt.
Opening or replaying a listening artifact likewise creates no evidence; only its independently
identified exercise question can write a verified attempt. The published MP3 lives beside its record
in `content/listening/`, never under `public/` — the WAV master stays in the studio, because it is
what QA ran on, not what a learner downloads.
**Every build copies the MP3s in** — `bun run build` for the site and for the desktop app alike —
unless `PUBLIC_ATLAS_AUDIO_BUNDLE=0` asks for a lean build with no binaries. The default is the
shipping build because an opt-in flag set outside the repository can vanish without any gate
noticing; `bun run deploy:smoke` checks that the live site's `audio/manifest.json` says it shipped.
TTS remains the live fallback for a recording that is absent or fails to load
(`src/integrations/audio-bundle.ts`, `src/lib/audio.ts`).

## Listening authoring boundary

Tonwerk is one app in two halves: `apps/tonwerk/engine/`, a local Python editorial service (not a
learner service), and `apps/tonwerk/ui/`, its only interface ([guide](apps/tonwerk.md)). SQLite keeps
immutable revisions outside the repository.

**A scene is the one artifact model.** Dialogue and narration are two kinds of one document
(`@da/schema/audio-scene`, Scene v1): a cast, utterances, an acoustic setting and a soundscape.
Rendering is a graph over that document — synthesis per line, then pace, placement, difficulty
deltas and mixing in a separate stage — so a take can be re-paced or re-placed without asking the
model again, and a warm render is a cache walk. Every render is keyed by the scene's own sha256 and
is therefore true of exactly one revision; saving an edit creates a new revision and returns the
project to `draft`.

**A scene publishes on its automatic QA; a person's approval is optional**
([ADR 0013](adrs/0013-designed-voices-and-automatic-publishing.md)). The report on a render fails on
a transcript that does not match the script, line by line or across the whole recording, or on a
background missing from the mix. Speaker similarity and the other measurements are reported and
decide nothing. Transcription is no proof of natural pronunciation, so what QA lets through is
corrected from use: a revision, a re-render and a republish. An approval is a named person, the full
checklist and the sha256 of the master they listened to; one that no longer matches the scene, the
variant or the master refuses the publish.

Publishing a dialogue (`scene publish`, `scene publish-checked`) takes a `dialogue` scene that is not
archived, at `automatically_checked` or `human_approved`; a current `natural` render with a passing
QA report; no decline on the current revision; a brief and a level; one to four voices that are
known, not revoked and cleared for publication; the originals of its imported sounds in the
repository; and no exercise item whose transcript the scene would contradict. A render by a test
engine needs a person's approval. `scene/publish.py` names every gate. The publisher writes the
record in `content/listening/`, its MP3, the provenance manifest under `data/audio-provenance/`,
which pins the master and the published file, and the generation brief when one is retained; it
writes no exercise set. A replacement is backed up under app data, and a failed write is rolled
back. `bun run validate` then holds the record to its entry in `data/listening-plan.yaml`, its MP3
and its provenance. Model licences and training-data provenance are separate claims from all of this.

A character owns one versioned voice profile — voice, fixed seed and baseline style — and a line's
cache identity includes that resolved profile, so a new variant for one character invalidates all
and only that character's lines. Sound is a second registry beside speech, because the two protocols
take different requests; a scene's sound is either a reference to bytes that exist, by digest, or a
prompt and a seed for bytes that do not.

Reading narration is a second bounded corpus on the same model, and **no publisher writes it**:
`scene publish` refuses a `narration` scene. The studio turns a Lesetext into a narration scene,
renders it with paragraph cue points and runs the same QA. The learner side reads a published
narration from `content/reading-audio/` as one full-text player with paragraph seek, with browser TTS
as the fallback. Changing one paragraph reuses every other paragraph's cache entry.

Vocabulary is deliberately a different boundary. Generating every headword, example, direction and
speed variant would multiply review and invalidation cost past what the review can carry, so word
cards keep browser TTS. A later canonical headword cache may be added for listening-mode cards, but
only with stable card and audio identity and the same exact-byte review and provenance rules — not
by treating dynamic examples as listening artifacts.

**Voice cloning is consent-gated, and consent is bound to bytes.** A consent document names the
exact SHA-256 of one reference recording and one scope: `evaluation` permits local work only, while
`publication` additionally requires a permitted use that explicitly allows publishing in this
course, a retention statement, and — for a minor — guardian consent and guardian-attested assent. A
cloned voice may be cast in published course audio only under a `publication` scope; a withdrawal is
recorded with its date rather than deleted, because a provenance record that edited itself on
withdrawal would be a false one. Nothing is recorded in the browser: a re-encode on the way in would
silently break the binding to exact bytes. The policy is
[product-protection.md](authoring/product-protection.md); this is the mechanism.

The research benchmark is a separate boundary again. It has its own model lock, writes only beneath
local application data, refuses course-repository output, never imports the publisher, and its
results cannot be exported into the course. Any later adoption is a separate product, policy,
provenance, model-lock and export-safeguard decision.

## Progress and storage

`src/lib/profile.ts` resolves local profiles. Each profile owns an IndexedDB database managed by
`src/lib/store.ts`; same-day UI resume state lives separately in localStorage.
`src/lib/managed-store.ts` owns connection and transaction recovery; the ordered localStorage
journal protects grades, attempts, session completion and Leben-in-Deutschland answers ([ADR 0006](adrs/0006-local-first-durable-learner-state.md)). Snapshot validation
and explicit v1–v12 migrations live in `src/lib/snapshot-schema.ts`, with deterministic merge
semantics in `src/lib/snapshot-merge.ts`. Snapshot v7 relocates the A1 Wortliste card identities
through the committed old-id → new-id inventory; collision merging preserves the most advanced
FSRS record and never duplicates a direction. Snapshot v8 adds the `lid` key — the LiD trainer's
question states, answer log and mock runs, kept out of `cards` and `attempts`
([ADR 0009](adrs/0009-third-party-and-official-material.md)); v1–v7 migrate to an empty one.
Snapshot v9 adds `reports` — the learner's in-app reports of a mistake, a union by id that
`bun run queue --reports` files into the shared queue
([ADR 0027](adrs/0027-a-learners-report-travels-with-the-snapshot.md)); v1–v8 migrate to none.
Snapshot v10 adds `examRuns` — finished runs of the Prüfung pages' official and own exam sets,
merged by run id with a later self-assessment winning, calibration that feeds no mastery
([ADR 0028](adrs/0028-an-exam-run-is-learner-state-and-travels-with-the-snapshot.md)); v1–v9
migrate to none. Snapshot v11 adds `discoveryRead` — the day each Entdecken piece was first
read to its end, merged by piece with the earlier day winning, used only by Heute's daily offer
([ADR 0031](adrs/0031-heute-offers-one-entdecken-piece.md)); v1–v10 migrate to none.
Snapshot v12 lets a report carry a `category` (mistake or remark), a `quote` of page text the
learner selected and the `section` heading it sits under; a v9–v11 file reads its reports without
them, and a v11 app refuses a v12 file rather than strip them.

The web app exports snapshots. Development middleware and the Tauri filesystem path can
automatically write them to `progress/<profile>/`. `bun run progress:audit` reads the latest
snapshot, grading rulings and current content contract to produce the evidence table used for
drill decisions.

An optional account adds a third destination: `src/lib/sync-remote.ts` uploads a gzipped snapshot
to `/api/sync/snapshot` and pulls the other device's before merging it locally. Local-first is
unchanged by it — with no account every call is a no-op. `bun run progress:pull` brings the cloud
copy back to `progress/<profile>/` so the personalization loop is unaffected. The reasoning is
[ADR 0007](adrs/0007-opaque-snapshot-sync-and-approval-accounts.md); the operations are
[`cloud-sync.md`](architecture/cloud-sync.md).

## Delivery and offline

The site is a static build served at `deutsch.vitavision.dev` from a Cloudflare Worker's static
assets (`wrangler.toml`), deployed by the Cloudflare Git integration watching `main`. The Worker's
`main` entry exists for `/api/*` alone — accounts and snapshot sync (`worker/`, D1 + R2); every
other path is handed straight back to the asset server. **There is deliberately no GitHub Actions
deploy**: two paths watching one branch race each other on every push, and `ci.yml` already gates
`main`. The site is served at the root — `withBase` (`src/lib/url.ts`) remains the one helper, so a
subpath mirror and the Tauri shell stay possible. `public/_headers` carries the response headers, of
which one is load-bearing: a cached `sw.js` strands an installed learner on an old build
permanently. The same build is an installable PWA: `src/integrations/pwa.ts` emits the manifest and
the service worker at `astro:build:done`, pinning a build id that is the content hash of everything
precached, so a no-op rebuild does not invalidate a learner's cache.

**The session pages fetch the corpus rather than inlining it.** `/session` and the Üben pages
read every card from `data/cards-<hash>.json` and every exercise set from `data/sets-<hash>.json`,
built once per build by `src/lib/corpus-payload.ts`; the pages carry only the URLs. A file's name
is its content hash, so it is immutable and shared by every page that needs it
([ADR 0008](adrs/0008-delivery-static-site-desktop-shell-worker.md)). Heute, Karten and Fortschritt
only count, so they carry headwords in their props instead, each list once. `scripts/page-weight.ts` holds
every HTML page under 1.5 MB in CI.

Four caches on four lifecycles. The **shell** is precached and versioned — content-hashed
`_astro/` assets, the icons and the offline page. The **data** files are precached and
cache-first in an *unversioned* cache, so a deploy that leaves the cards unchanged does not
download them again; activation drops the files a build no longer lists. **Documents** are
network-first and versioned, because a page's content is built into it and stale HTML is stale
course material. **Media** is cache-first and *unversioned*, because re-downloading the whole MP3
corpus on every deploy would be the most expensive thing the worker could do; a republished recording
keeps its URL, so an installed copy holds the old bytes until they are evicted. Both budgeted caches evict oldest-first against a byte budget rather than an
entry count, because page weight spans two orders of magnitude.

Three behaviours carry the offline promise and are covered by `tests/service-worker.test.ts`,
which evaluates the substituted template rather than a re-implementation: Range requests are sliced
out of the cached body into real 206s (Safari sends `Range` for every `<audio>` element, and a
cached 200 is why offline audio silently fails on iOS), eviction moves a re-visited entry to the
back of the order, and the data cache is precached, kept across an unchanged deploy and pruned. Updates are never applied silently — `sw.js` waits and the learner presses the
button, because reloading mid-exercise discards the attempt about to be logged.

## Multilingual rendering

English and Russian are the core explanation halves; Ukrainian is an independently authored half —
written from the German, never from a sibling half — required wherever a scope has entered a
Ukrainian authoring wave (a wave is a scope of files, not a mode of writing). German-medium
explanation halves ship with B1 content and are never backfilled to A1/A2. `src/lib/prefs.ts`
selects the requested half and defines fallback behavior; `packages/schema/src/langcheck.ts` and the validator
enforce parity and alphabet discipline.

Vocabulary keeps a complete standalone `en` gloss and may add `en_compact` for the dual-language
card surface. The compact form is used only when `pickSecond` resolves an actual RU/UK half;
EN/DE modes and a missing-UK fallback continue to show full English.

B1 articles invert the default ([ADR 0005](adrs/0005-explanation-languages.md)): German is the body, and each
section closes with a folded `<Translation>` (English first; a Russian-mode reader falls back to it)
and a folded `<Erklaerung>` holding the authored halves. Under `de` both folds are hidden.

German examples are source language, not proof that a record has a German-medium explanation.
This distinction matters in reference data and Wortnetze.

Redaktion derives per-topic language coverage from authored `<Bilingual>` and `<Erklaerung>` blocks (a
German-first article is complete in `de`; its optional `<Translation>` halves do not count). A language is
`complete` only when every block carries its half, `partial` when some do, and `unsupported` when
none do. The count is editorial visibility, not a request to backfill German.

## Page chrome

A visible page header says only what the navigation does not. The active top-nav link, Üben
sub-tab, breadcrumb or (below 768 px) the section menu already names the page, so an H1 that
repeats it is `sr-only`: it stays in the accessibility tree and costs no screen. A page's standing
"what this is for" description is the `title` tooltip of the link that leads to it
(`src/lib/nav-hints.ts`), in the explanation language, so it answers the question before the click
rather than on every visit after it. Content headers stay visible — a topic, deck, lesson,
discovery piece or reference table is named by its title, not by the navigation — and so do
instructions a learner needs before acting (Checkpoint, Einstufung, the unverified-practice note).

**Six top-level tabs:** Heute · Themen · Üben · Referenz · Fortschritt · Über
(`src/layouts/Base.astro`). Themen is one view, every topic in curriculum order grouped by level,
and each level heading carries that level's checkpoint in one line — done with a retake, waiting
with a way in anyway, or due; what to do next is Heute's card, and both ask `nextTopicFor`
(`src/lib/mastery.ts`), so the goal route leads on both. The path moves on once a lesson is worked
through, so the same card also names the first topic in course order that is not mastered yet, with
what it still lacks (`firstOpenTopic`), whenever that is a different one. Beside it Heute has two
sibling card tiles, Wörter and Formen & Muster, each counting the run it links to by the plan that run makes
(`planCardRun`, `src/lib/karten.ts`); each family's new cards a day are the learner's own choice
in the profile menu
([ADR 0032](adrs/0032-the-learner-chooses-each-card-familys-daily-budget.md)). Below the day's
work Heute offers one optional Entdecken piece in a single line (`discoveryOfferFor`, `src/lib/discovery-offer.ts`):
within the learner's reached level, highest level first, not read on an earlier day, rotating day by
day so a piece passed over is not offered again tomorrow; absent once the day's piece is read or
nothing is left. Read means the end of the text came into view after the time its German words take
at a fast reading speed (`isRead`, `src/lib/discovery-read.ts`), not a page opened
([ADR 0031](adrs/0031-heute-offers-one-entdecken-piece.md)).

**Two rows of navigation at most.** Üben has four tabs — Karten · Training · Prüfung · Entdecken
(`src/components/UebenNav.astro`) — and no row below them. Karten (`/ueben/karten`) is every
flashcard on one page: two start buttons, Wörter and Formen & Muster, one card family each
([ADR 0029](adrs/0029-pattern-cards-are-a-second-card-family.md)), each with the count of the run it
starts (`planKarten`, `src/lib/karten.ts`), and the deck list folded below them, by level. A run
is its own page (`/ueben/karten/woerter`, `/ueben/karten/formen`) with a link back to Karten.
Everything exam-shaped lives under Prüfung: its hub (`/pruefung`) is the map — one card per Goethe
level and one for Leben in Deutschland — and every page below it says where it sits with a
breadcrumb (`src/components/PruefungCrumbs.astro`), never a third row of tabs. Entdecken is reading
practice — optional real-world material, grouped by level — and keeps its `/entdecken` routes,
which light the Üben link; a piece page shows the tab row above its own title. Its first row leads
to every reading text of the course by level (`/entdecken/lesetexte`); a row there opens the text on
its topic page, where it has its narration and questions.

**Search is in the header, not in a tab.** It answers "where is …?" from any page, so it is a button
beside the profile menu, `/` and Ctrl K or ⌘ K, and opens over the page the learner is on
(`src/components/search/SearchDialog.tsx`). Below 768 px the light/dark switch moves into the section
menu to give it the room.

**A word card has no input mode to choose.** A production card (`x-de`) is typed. A recognition
card (`de-x`) is read — the German word shown, the meaning recalled and self-graded
(`cardPresentation`, `src/lib/card-presentation.ts`). Listening is practised in `listen`
exercises and the exam sections, not in the card queue. The form changes nothing about which
cards are due or how they are scheduled.

The header is one row at every width: a sticky header that wraps charges that row on every screen
of every page (it was 103 px on a phone and 83 px at 700 px before 0.6.6, 57 px after). Inside
the installed app, the footer does not offer to install it.

## Reference and discovery extensions

Reference pages are read-only projections of canonical content. Wortfelder organize words by
topic; Wortnetze organize them by base verb (`family`), by `prefix` or by meaning contrast. A
Wortnetz relation states both its type and its basis. Between two related words the type is a claim
the learner reads: `formation` when the meaning follows from the parts (*mitnehmen*), `family` when
it does not and the word is learned as a whole (*annehmen*). The basis:

- `current-meaning` for a synchronically useful relation;
- `historical` for an etymological claim, requiring an authoring source note;
- `mnemonic` for a visibly labelled memory bridge that must not be taught as a productive prefix
  rule.

The flashcard back may show at most two compact relations from the same canonical network data. A
`family` or `formation` relation explains the word it leads to, so that word's card shows it first
(`wortnetzContexts`, `src/lib/srs.ts`).
Adding such context must not change card ids, SRS scheduling or snapshot state.

## Change boundaries

- Change a content shape in `packages/schema/src/index.ts`, collection wiring and validator/tests together.
- Change persisted state only with an explicit migration and old-snapshot tests.
- Change curriculum identities only before learner data exists, or with a documented migration.
- Change evidence semantics only with production-scoring, mastery and audit tests.
- Add a reference/discovery surface without completion state unless it becomes an intentional
  learning activity with a separately designed evidence contract.

The active product sequence is maintained in [`roadmap.md`](roadmap.md) and executable tasks in
[`backlog/`](backlog/README.md).
