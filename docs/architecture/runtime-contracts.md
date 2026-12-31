# Runtime contracts

Status: active engineering checklist. [overview.md](../overview.md) is the system map; `CLAUDE.md` owns
authoring rules.

| Contract | Source of truth | Required companion checks |
| --- | --- | --- |
| Content shapes | `packages/schema/src/index.ts`, `src/content.config.ts` | validator and schema tests |
| Curriculum order and graph | `content/atlas.yaml`, `packages/content/src/curriculum.ts` | contracts/deepens tests |
| Review queue and daily new-card budget | `src/lib/decks.ts` | review-plan tests |
| Karten counts and vocabulary card presentation | `src/lib/karten.ts` (`planKarten`: each start button plans as the run it starts), `src/lib/card-presentation.ts` (`cardPresentation`) | karten, card-presentation and flashcard-grade-optimistic tests |
| A near-synonym on a typed vocabulary card: an answer that is `wrong` for its card but the full correct answer of another vocabulary card sharing a sense with it — in one language the front shows, noun with noun and verb with verb — gets one line and keeps the showing open; it writes nothing (no grade, miss, retry or attempt). An empty answer gives up and is graded. The line speaks of the translation, because a shared gloss does not prove that the German words are close. Every surface looks the word up in the cards file: Heute's session and the Karten runs hold it, a deck page fetches it at the first keystroke and until then knows its own deck | `src/lib/near-synonyms.ts` (`nearSynonym`), `src/lib/prefs.ts` (`meaningHalves`), `src/components/srs/FlashcardSession.tsx` (`check`) | near-synonyms and flashcard-near-synonym tests |
| Fortschritt's vocabulary groups (level, deck, part of speech): each headword shipped once, the groups' card ids rebuilt in the island | `src/lib/vocab-groups.ts` | vocab-groups tests |
| In-session retry after "Again" or a missed LiD question | `src/lib/requeue.ts` | requeue tests, `tests/lid-question.test.tsx` |
| Training eligibility and interleaving | `src/lib/training.ts` (`isServed`: a retired set is never served, while `revisionLookup` still resolves it; `allocatePrioritySlots`: band 1 at most half the priority slots, bands 2 and 3 one each when non-empty; band 3 deals `unarmedArmingKeys` first, then never-attempted sets) | eligibility/broad-retrieval, session-serving and task-set tests |
| In-run retry of a failed `translate` | `src/lib/training.ts` (`withRetry`), `src/components/training/MixedTraining.tsx` | session-serving and mixed-training-retry tests |
| Recording playback: one play budget per recording per run, transcript only after the run's last question on it and below that question's feedback — a task set's shared panel and the questions of a `-hoeren` set or a training session alike. The player's state is the audio element's own `play` and `pause` events, so a media key and the button show the same; a play is counted when the element starts from idle, whoever started it, and going on after a pause costs none. The element's source changes only while it is idle: a new source silences it without a `pause` event | `src/lib/recording-run.ts` (`recordingKeyOf`, `isLastOnRecording`), `src/components/exercises/RecordingPlayer.tsx` (`usePlayBudgets`), `ExerciseSet.tsx`, `MixedTraining.tsx`, `ProbeStep.tsx`; the browser voice in `src/lib/speech.ts` (`speakGermanSequence`) | recording-run, task-set panel, audio-comprehension replay and speech-sequence tests |
| Mastery and navigation evidence | `src/lib/mastery.ts`, `src/lib/placement.ts` | mastery/placement tests |
| Delayed probes | `src/lib/probes.ts` (`armedAt` is the one arming rule, for the session, Heute, Fortschritt and `progress:audit`: the earliest verified attempt on an authored `arming` item or on any practice/drill item in the family's own topic under the family's `focus`) | probe and probe-fallback-arming tests, progress audit |
| Scoring and focus attribution | `src/lib/scoring.ts`, `src/lib/table.ts` (`acceptedCellAnswers` is the one reader of a table cell's key, for `TableFill` and the validator), `packages/grading/src/production.ts`, `packages/grading/src/evidence.ts` (`focus_evidence` predicates: where an item declares them they decide attribution — on `translate`, `listen` and the `cloze`/`order`/`table` islands alike (`islandAttribution`, `src/lib/evidence.ts`) — and a `failed` match beats `dictationSlip`) | grading/contract, evidence, focus-attribution, focus-evidence and table-grading tests |
| "What you are practising here is right" after a wrong `translate`: display only, never logged; shown only when each wrong word is one that cannot touch the tag's point, because a verdict without `focus` says no more than that no *pinned* word diverged; an item's `focus_evidence` must read `retained` | `packages/grading/src/production.ts` (`trainedPointHeld`), `src/lib/trained-point.ts` (`VERB_POINT_FOCUS`) | trained-point tests |
| Equal spellings: where the official rules allow two spellings of one word (*zu Hause* / *zuhause*), a `translate` answer and a typed `cloze` gap or `table` cell take either, from one closed table; a split form with a literal reading of its own (*auf Grund*, *in Frage*) is taken for the joined one only; `key_tokens` and `focus_evidence` read the learner's sentence in the spelling of the closest accepted rendering (`spelledLikeItem`); dictation takes only what its item lists | `packages/grading/src/variants.ts` (`respellLike`) | spelling-variants tests |
| Numbers: a `translate` answer takes a whole cardinal 0–100 in figures or in words (*um 9 Uhr* / *um neun Uhr*); 1 only before *Uhr*, because elsewhere *ein* is an article; an ordinal or date (*3. Mai*), a time with minutes and a typed gap or cell take only what the item lists; a wrong figure is never a spelling slip, and is charged to the tag only where the item pins it or its `focus_evidence` says so | `packages/grading/src/variants.ts` (`respellLike`), `packages/grading/src/production.ts` | number-variants tests |
| Profiles and learner storage | `src/lib/profile.ts`, `src/lib/store.ts` | snapshot/store tests |
| Snapshot compatibility | `src/lib/snapshot-schema.ts`, `src/lib/snapshot-merge.ts` | all-version migration tests |
| Heute's one optional Entdecken piece: within the reached level, highest level first (the next level joins when only one piece is left at the top), not read on an earlier day, a rotation by day number so consecutive days differ, absent once the day's piece is read or nothing is left; a piece is read when a sentinel after its text is in view and the page has been open at least its German word count at `READ_WORDS_PER_MINUTE` (floor `MIN_READ_MS`) — opening is not reading; the first day read is kept under the `discoveryRead` key, merged by piece with the earlier day winning, never shown and never evidence ([ADR 0031](../adrs/0031-heute-offers-one-entdecken-piece.md)) | `src/lib/discovery-offer.ts`, `src/lib/discovery-read.ts`, `src/components/today/ZumLesen.tsx`, `src/components/discovery/MarkRead.tsx` | discovery-offer tests |
| In-app reports of a mistake or a remark: one control for every item type (`ItemView`), the flashcard back and the footer, and a report on any text selected inside `main` (the learner's own inputs excluded) that keeps the quote and its section heading; kept under the `reports` key, a union by id, never an attempt; its keystrokes never reach a session hotkey; filed into the queue once per id, a quote with the source line it was found on ([ADR 0027](../adrs/0027-a-learners-report-travels-with-the-snapshot.md)) | `src/lib/reports.ts`, `src/components/ReportMistake.tsx`, `src/components/SelectionReport.tsx`, `packages/content/src/queue.ts` (`fileReports`, `reportTarget`, `quoteLocation`) | reports, report-mistake, item-view and queue tests |
| Exam runs on the Prüfung pages: one module sat through is one run, kept under the `examRuns` key through the journal, merged by id with the later self-assessment winning, capped to the newest; an own-set run is recorded when the last item of a round is answered and keeps what was given on each wrong item; a run holds no official task or key, and never adds an attempt or touches mastery; the device-local history moves into the active profile once ([ADR 0028](../adrs/0028-an-exam-run-is-learner-state-and-travels-with-the-snapshot.md)) | `src/lib/exam-runs.ts`, `src/components/pruefung/useExamRuns.ts`, `src/components/pruefung/UebungsSaetze.tsx`, `src/components/pruefung/RunMistakes.tsx` | exam-runs, goethe-exam-simulator and uebungs-saetze tests |
| Language selection | `src/lib/prefs.ts`, `packages/schema/src/langcheck.ts` | i18n tests and validator |
| Shown headword vs keyed headword (reflexive `sich`) | `packages/schema/src/headword.ts` (`shownHeadword`; the validator reads its `reflexivityDeclared`), `src/lib/typing.ts` (`shownAnswer` displays, `checkCardAnswer` grades the raw key) | reflexive-headword tests, validator |
| Explanation prose shape | `packages/content/src/prose-shape.ts` (authoring-time only; never imported by runtime) | prose-shape tests, validator, `bun scripts/prose-shape.ts` |
| Positional references to shuffled options | `src/lib/option-references.ts` (authoring-time only; never imported by runtime) | option-reference tests, validator |
| Answer-shaped rendering of an input | `src/components/exercises/Cloze.tsx` (`gapWidthCh`) | cloze gap-width tests |
| Same-day lesson resume | `src/lib/resume.ts` | resume tests |
| Durable write path (journal, replay, retry deadline, late-settle confirmation) | `src/lib/write-journal.ts`, `src/lib/store.ts` ([ADR 0006](../adrs/0006-local-first-durable-learner-state.md)) | write-journal, store-persistence-retry and journal-storage-blocked tests |
| Managed transaction recovery | `src/lib/managed-store.ts` ([ADR 0006](../adrs/0006-local-first-durable-learner-state.md)) | managed-store and progress-transition tests |
| Single-flight coalescing write queue | `src/lib/store.ts` (`enqueueUpdate`) ([ADR 0006](../adrs/0006-local-first-durable-learner-state.md)) | store-write-queue and persistence-alert-tiers tests |
| Recovering read path (timed retries, deadline, stall log) | `src/lib/store.ts` (`withReadRetry`), `src/lib/stall-log.ts` ([ADR 0006](../adrs/0006-local-first-durable-learner-state.md)) | store-read-retry, stall-log and curriculum-path-loading tests |
| Tauri filesystem integration | `src/lib/syncdir.ts` | browser path plus Tauri guard, syncdir-shrink tests |
| Desktop exit flush | `src-tauri/src/main.rs`, `src/lib/autosync.ts` (`initExitFlush`/`flushForExit`) | `cargo check`; manual Cmd+Q smoke (needs a webview) |
| Session-probe caching | `src/lib/sync-remote.ts` (`classifySessionResponse`) | sync-remote session-probe tests |
| Session content files and their cache | `src/lib/corpus-payload.ts`, `src/components/session/CorpusIslands.tsx`, `src/integrations/service-worker.js` ([ADR 0008](../adrs/0008-delivery-static-site-desktop-shell-worker.md)) | corpus-gate and service-worker tests; `bun scripts/page-weight.ts` after a build |

## Non-negotiable invariants

- Persisted identities are contracts. Renaming topics, exercise sets, items, outcomes, decks or
  card headwords requires an explicit migration. Set renames go through one permanent map
  (`src/lib/set-id-migration.ts`), applied at snapshot import, in the attempt dedupe key, on every
  read of the attempt log and in `progress:audit`.
- Historical attempts keep their logged result and revision; current answer keys never replay them.
- Unverified writing and speaking remain practice evidence and never raise measured mastery.
- Mixed training deals no `speak` and no `write` item (`isGradedInTraining`,
  `src/lib/training.ts`): open production is done on its topic page, where the learner chose it.
- Placement may advance the recommended path but never raises a topic’s measured tier.
- Probe state is derived from the attempt log and served before contaminating practice.
- Fresh-card introductions are budgeted per day and per card family, not per rendered queue.
  Words: a per-profile choice of 5, 10, 15, 20, 30 or 40 (`da:newcards:<profileId>`,
  `getDailyNewCards`), 15 when nothing valid is stored (`DAILY_NEW_CARDS`). Formen and Muster
  together: a per-profile choice of 5, 10, 15, 20 or 30 (`da:newpatterncards:<profileId>`,
  `getDailyNewPatternCards`), 5 when nothing valid is stored (`PATTERN_DAILY_NEW_CARDS`). Both
  lists and parsers are in `src/lib/daily-new-cards.ts`; a stored value not on its list reads as
  the default. Both keys are device-local and not in the snapshot. Every gated surface passes its
  family's choice to `planReview` as `dailyNewCap` (`getDailyNewCardsFor(family)`): Heute's two
  tiles and the Karten runs and buttons through `planCardRun`/`planKarten` (`src/lib/karten.ts`),
  the session through `planVocabStep`/`planPatternStep` (`src/lib/session-steps.ts`). A gated
  queue may hold the whole budget at once, and what one surface introduced today is spent for
  every other (`introducedToday`).
- Cards come in two families ([ADR 0029](../adrs/0029-pattern-cards-are-a-second-card-family.md)):
  vocabulary (`de-x`, `x-de`) and pattern — `formen`, built by `buildDeck` beside a production
  card, and `muster`, one per entry of an authored Muster deck (`content/muster/`,
  `buildMusterDeck`; card id `<deck>::<entry id>::muster`). Muster fits ADR 0029 as written — it
  is the "authored pattern decks" its consequences name — so it adds no decision. `planReview`
  plans one family per queue (`family`, default `vocab`), so no vocabulary queue deals a pattern
  card. Each family has its own daily budget counted over its own cards
  (`introducedToday(…, family)`; pattern: the learner's pattern choice, shared by Formen and
  Muster). A fresh Formen card waits until its word's `x-de` card has been graded; a fresh Muster
  card waits until its entry's `level` is not above `reachedLevel` (the same gate as every fresh
  card). Fresh pattern cards are ordered by `orderPatternFresh` (`src/lib/pattern-pacing.ts`,
  [ADR 0030](../adrs/0030-new-pattern-cards-follow-weak-focuses.md)) over eight kinds — plural,
  verb and the six `MUSTER_KINDS` (`patternKind`). Each card's `shapes` are
  derived at build time (`buildDeck`, `buildMusterDeck`, `rektionShapes`) and name its focus tags
  through the one table `PATTERN_FOCUS`; an Umformung, Deklination or Präposition card instead carries the
  registered tags its entry names (`CardRef.focus`,
  [ADR 0033](../adrs/0033-a-sentence-transformation-is-a-muster-kind.md),
  [ADR 0034](../adrs/0034-endings-and-prepositions-are-muster-kinds.md)),
  and `patternFoci` reads both. The order is: one card from each kind idle `PATTERN_KIND_FLOOR_DAYS`
  days or more (longest idle first); then the cards whose tags are in `weakFocuses(ctx.attempts)`,
  their kinds taking turns, the worst focus first; then the rest by rotation, the fewest started
  first. Within a kind: weak-focus cards first, then lower level, then file order (Muster) or the
  oldest production card (Formen). It runs after every gate and is deterministic. Reading
  `weakFocuses` is the only link: a pattern grade writes no attempt, so it never feeds that list.
  The Karten page's compact list (`patternWordsOf`) carries the shapes and those tags, so its plan is the run's
  plan card for card. Due cards stay due-first. A Muster card's frame is `reps % frames` (`musterFrameIndex`), pinned per
  session so a retry shows the frame it was missed on; no field is stored for it. Its gap is
  graded by `checkMuster` (`src/lib/typing.ts`): `checkTypedAnswer`'s normalisation and umlaut
  near miss, case graded except the first letter of a gap that opens a sentence (the cloze
  grader's `clozeGapHeads` rule), and for `kind: rektion` the determiner twins of each authored
  filling (`rektionTwins`: same ending class, a fused preposition's unfused forms) — the pattern
  is graded, not the determiner. Vocabulary summaries — word mastery,
  `deckWords`/`deckCardRefs`, a topic's reviewed cards, "cards started" — read the vocabulary
  family alone (`directionFamily`, `cardIdFamily`), and Muster cards are never in `getAllCards`,
  which those surfaces read; only the session corpus file and the compact pattern lists the
  Karten page and Heute count from (`patternWordsOf`) join the two. A pattern card writes
  no attempt. The daily session deals pattern cards in their own step ("Formen & Muster") between
  the word cards and training (`planPatternStep`, `src/lib/session-steps.ts`: due first, then
  fresh), which exists only when that queue holds a card. Each card step holds its base length
  (`VOCAB_STEP_CARDS` 15, `PATTERN_STEP_CARDS` 10) or its family's daily budget when that is
  larger (`stepCards`), capping due cards and the whole step alike; the vocabulary step adds new
  cards only when some but fewer than `VOCAB_STEP_MIN_DUE` are due. The Karten page's Formen &
  Muster run (`/ueben/karten/formen`) plans the same family uncapped, and its button counts that
  plan (`planKarten`, `src/lib/karten.ts`). Heute has two sibling tiles, Wörter and Formen &
  Muster, each a `DueBadge` counting the run it links to (`planCardRun`); the word tile counts
  the vocabulary family alone,
  and `progress:audit` reports Formen cards and Muster cards (per kind) apart from the vocabulary
  card totals.
- Nothing above the learner's reached level is dealt fresh (`src/lib/level-gate.ts`): no new
  card, no training item, no delayed probe. The first level is always open; a later one opens
  when the previous level's checkpoint is covered (`checkpointCovered` over the `doors` every
  gated surface is given), when a topic of that level is behind the learner (`pathDone`), or
  when the goal route's next topic is there. A topic page sets `readAt` on mount and a
  session-dealt attempt counts as practice, so neither may open a level; nor does the next
  lesson's level, since finishing the B1 path is not starting B2. Graded cards stay due.
- A vocabulary card's presentation is derived, never stored or chosen: production (`x-de`)
  typed; recognition (`de-x`) read and self-graded (`cardPresentation`,
  `src/lib/card-presentation.ts`); no card is dictated. Either form grades the same card id
  through the same `grade()` — one FSRS state per direction, no attempt, no record of the form —
  so presentation never changes which cards are due. The former input-mode
  key `da:cardinput` is removed on mount (`retireCardInputMode`) and never read; it was never
  part of the snapshot.
- A page load's cloud pull is announced and waited for (`src/lib/sync-status.ts`). The header
  shows it while it runs; a merge that brought another device's work fires
  `da:progress-synced`, and the Heute islands re-read on it (`useProgressSyncRound`). The queue
  builders (`SessionFlow`, gated `FlashcardSession`, `MixedTraining`) await
  `whenStartupSyncSettled()` before their first plan, at most `STARTUP_SYNC_WAIT_MS`, and never
  re-plan mid-session. A forced sync joins one already in flight and returns its outcome.
- Queue planning reads a card's identity only (`CardRef`: id, deck, headword, direction), so
  `planReview` is generic over it. A surface that only counts (DueBadge) plans from ids rebuilt
  from headwords (`decksOf`/`deckCardRefs`) instead of inlining the built cards. It is still the
  same plan: `tests/review-plan.test.ts` holds the two queues equal under one seed.
- A card missed in a session shows its answer at once but is retried only after other cards —
  8 for a word not retrieved at all, 50 for a lapse or a near miss, halved per further miss, never
  fewer than 3 (`recordMiss`). The gap orders today's queue only; FSRS alone schedules the card.
  A missed Leben-in-Deutschland question follows the same rule (`LidPractice`).
- A `translate` answered wrong in mixed training comes back once in the same run,
  `AGAIN_GAP_UNFAMILIAR` items later or last (`withRetry`), as the same sentence in a lighter
  form derived at runtime (`scaffoldFor`): an `order` of `answer` when the focus is a word-order
  tag (`WORD_ORDER_FOCUS`), else a `cloze` gapping its `key_tokens`; with no focus, a cloze if it
  can, else an order. Both show the prompt as the meaning and keep `explain`. The derived order
  accepts every `accept` rendering its chips can build, spelled as the chips spell it. Where the
  format cannot be derived the retry is the item itself: an order over twelve words, a cloze with
  nothing to gap, gaps over half the sentence, or a rendering that differs at two gaps at once.
  The second try is **never logged**: the first answer is the attempt, so `buildSession`,
  `lessonCompleted`, `topicTier`, `weakFocuses` and `armedAt` never see it — three of those read
  every attempt whatever its evidence class, so a logged cloze answered right would become the
  translation's last attempt and hide the failure. A retry is never retried, and a saved run
  restores it, lighter form included, under its own uid (`RETRY_SUFFIX`, `retryEntry`).
- Mixed training shares its priority slots out (`allocatePrioritySlots`) rather than filling
  the bands in turn: the items last answered wrong outnumber a session's slots on a real log, and
  filled first they starved weak-focus items, drills and every never-attempted item.
- The session pages receive the corpus as URLs of content-hashed files, never as props
  (`corpusUrl`), and an island never mounts on a missing file: `CorpusGate` shows loading or an
  error with a retry until every file has arrived, because an empty list would plan "nothing due".
  No HTML page may exceed 1.5 MB (`scripts/page-weight.ts`, run in CI).
- The course search reads a third such file, `data/search-<hash>.json`, built from the collections
  by `buildSearchIndex` (`src/lib/search-index.ts`). Every page names its URL and none requests it
  or the dialog's code before the learner opens the search (`src/lib/search-shortcut.ts`); the
  service worker precaches both, so it works offline. The index holds course content only, never the
  learner's data, and a failed download shows an error with a retry, never "nothing found". Its links
  rest on ids other pages render, `readingAnchor` and `wordAnchor` (`src/lib/url.ts`): both sides
  call the function. `searchKey` (`src/lib/search-key.ts`) is the one folding for every search field
  that tolerates typed umlauts.
- Bulk data that stays in a page's props is in the page once. An island's props are its own copy, so
  parts that read the same list share one island and render into the static page's slots through
  portals: `HeuteIsland` (`[data-heute]`; topic graph, decks, probe families) and `KartenIsland`
  (`[data-karten-due]`, `[data-deck-summary]`). Each part keeps its own store read and its own
  loading and failure states.
- No database is created before a learner profile exists; the final profile cannot be deleted.
- References, documents, discovery pieces and learning figures create no progress or review debt.
- Persisted UI choices receive migrations when their value domain changes.
- Build-time claims on `/about` are computed from content, never typed by hand.
- A progress write is journaled synchronously before it is attempted, retried on a timer, and
  loud in the UI once it is late — silence is never an outcome ([ADR 0006](../adrs/0006-local-first-durable-learner-state.md)).
  Every write behind `withPersistenceRetry` or the journal must be idempotent (`attemptKey`
  dedupe, `applyGradeAt` ts-guard); a non-idempotent write may not use them.
- A write that settles **after** its deadline still confirms itself: `withPersistenceRetry` calls
  `onLateSettle`, the journal helpers pass `confirmOp`, and the entry comes off. idb-keyval
  resolves on `transaction.oncomplete`, so a resolve is a commit — an entry that outlives its own
  landed write is the alert claiming the learner's data is unsaved when it is on disk. A late
  *rejection* is not a settle ([ADR 0006](../adrs/0006-local-first-durable-learner-state.md)).
- Store writes go through `enqueueUpdate`; the managed adapter owns the live connection and
  transaction. Its 10-second watchdog aborts stalled transactions and retries only after an
  observed terminal event. An unconfirmed abort blocks further operations until restart.
  A page that enters the back/forward cache (`pagehide` with `persisted`) aborts its live
  transactions and refuses new ones; one restored from the cache reloads if it had any.
  WebKit commits an IndexedDB transaction only when the page says so, so a transaction frozen
  in a cached page keeps its lock on `progress` until the page is evicted (30 min). Every
  transaction on the next page queues behind it, and the watchdog's abort of a queued
  transaction is never acknowledged. On the desktop app that turned one quick click during the
  launch replay into the restart banner. A two-page probe in the system `WKWebView` reproduces
  it: the second page's write stalls past 20 s without the abort and lands at once with it.
  The 45-second journal caller deadline never releases the active drain or enqueues duplicates.
  Daily completion, grades and attempts share an ordered, profile-scoped journal drain.
  See [ADR 0006](../adrs/0006-local-first-durable-learner-state.md).
- Storage failures remain journaled. Deterministic invalid operations may be quarantined only
  after their evidence is saved; a full/unwritable quarantine leaves the original pending.
  Journal overflow warns without discarding entries. Refused journal updates retain an in-memory
  copy and show the storage-blocked warning, never a promise of durability after restart.
- A stalled or implausibly empty progress read renders an explicit error state — never a
  fresh-profile view, and never feeds `planReview`. "Implausibly empty" means empty against the
  profile's one-way `da:seen-data` marker.
- **Reads get the same timed retries writes do, and every load surface distinguishes three
  states**: still reading, read failed, confirmed empty ([ADR 0006](../adrs/0006-local-first-durable-learner-state.md)).
  Every critical-path read goes through `withReadRetry(op, { surface })` — attempts at 0/2/5 s,
  `StoreStallError` at 10 s, the stall written to `da:stall-log:<profileId>` with counters only.
  A read that *rejects* is not retried; only silence is. A surface making a claim about progress
  renders `ProgressLoadError` with a retry; a badge or counter renders an explicit unknown, never
  a confident `0`. Two supporting rules: **nothing may sit between `getStore()` and its handle** —
  a migration awaited there hangs every page behind a full-blob read, so the card-id migration has
  one owner (`PersistenceAlert`, once per launch) and runs behind `da:cardid-migrated:<profileId>`,
  set only on success —
  and **a repair that rewrites a whole blob commits in one `update()`**, never a `get` then a
  `set`, or it drops the grade written in between.
- **No snapshot writer ever shrinks an existing snapshot file.** All three hold it the same way —
  `progress:pull` refuses and parks, the dev middleware answers 409 `would-shrink`, and the
  desktop writer (`writeSnapshotToSyncDir`) parks a sibling `<date>.conflict-<stamp>.json`. Fewer
  attempts than the existing file means a staler state (a second container, a stalled read), and
  an unparseable existing file is parked around, never overwritten.
- **The session probe caches only definitive answers.** A parseable 2xx and a 401/404 are facts
  about the account and may be memoized; everything else (5xx, gateway pages, non-JSON 2xx) is a
  fact about the moment, is never cached, and surfaces from `syncNow` as `error /
  session-probe` — never as `off / signed-out` (`classifySessionResponse`, the #143 class).
- No input is sized, capped or captioned from the answer it is waiting for. A cloze gap was
  drawn at `answers[0].length + 2`, so `Es gibt hier ___ Supermarkt.` fitted only *einen* of
  *einen / eine / ein* and the item scored a width judgement as accusative mastery. Every gap
  now rests at one width and grows with what the learner typed. The same applies to
  `maxLength`, `placeholder`, `size` and any cell width derived from an answer string —
  `FormFill` and `TableFill` are CSS-sized and must stay so. Nothing catches this class: the
  validator sees a well-formed item, the grader sees a correct answer, and the learner is the
  only observer positioned to notice.

## Change procedure

1. Identify the source-of-truth row above and read its tests before editing.
2. Change the implementation, migration and tests in the same commit.
3. Preserve old snapshots and persisted ids unless the change explicitly migrates them.
4. Run `bun run validate`, `bun test`, `bun run check`, `bun run lint` and `bun run build`.
