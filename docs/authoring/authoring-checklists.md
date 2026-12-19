# Authoring checklists and the personalization loop

The end-to-end procedures, lifted out of [`CLAUDE.md`](../../CLAUDE.md): what a finished topic owes,
what the lesson cycle requires, and how a drill is derived from real learner evidence.

CLAUDE.md keeps the nine-line checklist skeleton. This file keeps each line's reasoning, the
hazards that are invisible until they fire, and the full drills-from-progress procedure.

## Checklists

New topic — a topic is not done until every line here is:
0. For B1.4 and later, read the
   [`authorship-provenance` skill](../../.claude/skills/authorship-provenance/SKILL.md) and maintain
   the topic record in `data/authorship-provenance.yaml`. Its human review stays pending until
   Vitaly makes a decision it can record; whether the topic is reviewed is the review ledger's, not
   the record's ([ADR 0015](../adrs/0015-review-is-reading-provenance-is-decisions.md)).
1. `content/topics/<level>/<id>.topic.yaml` — the manifest — and `<id>.mdx` beside it: the article following the skeleton, prose only, no frontmatter ([ADR 0002](../adrs/0002-topic-manifests-and-learning-activities.md)).
2. Learning activities in `content/exercises/<level>/` — every topic has exactly one
   `role: practice`, `activity: core`, `stage: geruest` Grundübung of 8–15 items, named explicitly by
   `primary_practice`; and at least one productive `activity: application`, `stage: transfer` in a
   fresh context, written only. Listening, speaking and documents are `activity: task` sets with
   their `skill` ([ADR 0019](../adrs/0019-a-topics-exercises-are-three-steps.md)). Add `extension`
   only for a coherent extra contrast/subskill and `remediation` only for a named confusion. Every teaching set declares `title_de`; every item has `explain`; every
   `translate` has `key_tokens`. Include the modes the outcomes claim. Item-mix checks are per topic,
   not per file. `bun run activity:audit` shows architecture and review queues without inventing a
   score. Compatibility with a test profile never justifies a pedagogically incoherent set.
3. Pretest in `content/exercises/<level>/<id>-pretest.yaml` — 3 `mc` items probing the topic's core rules, referenced via `pretest`.
4. Probe family in `content/exercises/<level>/probe-<id>.yaml` — `role: probe`, 3 **parallel variants**: different tasks, **one competence**. Never listed in `exercises`. Two rules, both validator-enforced, and both easy to get wrong in a way that looks fine:
   - **All three variants carry the same `focus` and the same `outcomes`.** `dueProbe` serves one unused variant per interval, so variants that test *different* things measure each of them exactly once, at exactly one delay — and a retention curve needs the same competence at several delays. There is then nothing to compare, and the number that comes out looks like retention without being it. A topic with two competences worth delayed evidence owns two families, not one family with two kinds of item.
   - **A variant may not be answerable from memory of a practice item** — that measures recognition of the item, not retention. Write each against the topic's existing answer keys: new people, new situation, new lexis, same rule.
   **One family probes one competence; a topic may own several families** (`probe-<topic>-<competence>.yaml` beside the plain `probe-<topic>.yaml`). Start with the thing the lesson is *about* — a topic's other outcomes get their evidence from practice, which is where outcome mastery comes from anyway. A second family is worth authoring for one of two reasons, and both are measured, not assumed: to probe a competence the topic teaches but nothing checks after a delay, or to give an already-probed competence a **second response format**, since one family serves one variant per interval and so caps at three attempts, ever — below the readability floor the retention gate applies.

   Two hazards specific to a *second* family, neither of which the validator can see:
   - **Type decides what a format can grade.** A `cloze` gap grades a **form**, never a **position** — the slot is given, so the learner cannot put the word anywhere else. So `verbzweit`, `nicht-position`, `modal-satzklammer` and the other placement tags cannot get a cloze twin at all; their second family must probe a different (form) competence. `cloze` is otherwise the best second format: it is always attributed, because the gap *is* the graded token, so a miss cannot land in the "target retained, sentence missed elsewhere" bucket that a `translate` probe produces.
   - **A second family never re-arms the topic — but measure it anyway.** A family's clock reads only its own `arming:` list and its own topic's practice and drill items under its own `focus` (`armedAt`, `src/lib/probes.ts`), so a new family cannot touch an old one's clock. It can start its *own* clock in the past, though: practice under its tag that the learner did long ago arms it at once. **Capture `armedAt` before and after**, because a source reading is not a measurement.
5. Reading text in `content/reading/<level>/<id>.yaml` — `kind: intensive`, normally ~90–130 words at the topic's level, 6–10 glosses, 3 comprehension questions; referenced via `reading`. The word band is a **tripwire, never a pass/fail requirement**: review purpose, coherence, input load, glosses and questions by hand, and keep a shorter or longer text when every sentence earns its place. Redaction displays the measured count but does not create a finding from it. An extensive reader is a *different artifact* (`kind: extensive`, 250–400 words, ≤2 questions, ~1 gloss per 40 words) and is meant to be read straight through.
6. Vocab file if the topic introduces a word field (20–40 entries; A2 units are thinner — see below). Fill `ipa` with `bun run gen:ipa`, then review it against [`docs/authoring/lautschrift.md`](lautschrift.md) — the generator is weakest exactly on compounds, separable verbs and loanwords.
7. Add the unit slot to `content/atlas.yaml`, and 2–5 can-do `outcomes` to the manifest. **Every outcome must be referenced by at least one item in a `role: practice` or `role: drill` set, or by at least one reading question** (validator-enforced). Pretests, checkpoints and probes deliberately do not count: a pretest is a guess taken *before* the lesson, and a checkpoint or probe *tests* an outcome rather than teaching it — an outcome that is only ever tested was never practised. An outcome nothing measures can never light up, and a probe on it can never arm.
8. New `focus` tags registered in [`focus-tags.md`](focus-tags.md) **and** in `focusIntroducedBy` (`packages/content/src/focus-tags.ts`).
9. `bun run validate` must pass.

**A2 vocabulary — recycle, never adopt.** The lexical fields are largely spent: twenty-five decks own 711 headwords, and the validator hard-fails a headword that appears in two of them. Eleven decks are deliberately *unowned* (the Goethe-A1 Wortliste completion decks); they gate their fresh cards on the learner's level rather than on a topic. Listing one of them in a new A2 topic's `vocab:` would flip that gate to "this A2 topic has been opened" and push hundreds of A1 words behind A2. So an A2 unit **recycles** the A1 field deck in its article, reading and exercises, and **owns one thin new `level: A2` deck** (12–24 entries) of language no deck already teaches — the genuinely A2 words plus the chunks that carry the function. Receptive-only language (announcements, listing abbreviations, form headings) belongs in readings and article tables, never in a deck: every vocab entry becomes *two* cards, so a deck cannot teach for recognition alone.

**Since P5-6, `cards: recognition` makes single-card understand-only entries legitimate for B1 decks** — one card instead of two for language the learner must understand but will never produce; set it at authoring time only, never retrofitted to a shipped entry, because the direction is in the card id and flipping deletes the production card's SRS history.

**Wortliste completion decks are unowned.** Closing a level's Wortliste is a *separate* artifact from its units: decks of 15–45 entries, `level: <the level>`, that **no topic lists in `vocab:`** — exactly like the eleven A1 completion decks. Listing one in a topic's frontmatter flips its fresh-card gate from "≥1 topic at this level opened" to "this topic opened", which is the same trap as adopting an A1 deck. Regroup rather than mirror the manifest's sections (they are a transcription convenience, and run from 1 to 92 words), and remember the rule the `~` exists for: **a word earns a card iff an A2 learner could plausibly *produce* it.** Rarity is not a licence to `~` — `nirgends` and all 43 Berufe get cards; `z. B.` and `hin`/`her` do not. The partition and the exclusion list are frozen in [`docs/curriculum/a2-b1.md`](../curriculum/a2-b1.md).

---

## Topic shape (the target every topic converges on)

A learner opening the Übungen tab of any topic should meet the same four steps doing the same jobs.
A new topic ships in this shape; a shipped topic is brought to it when its sets are next touched.
`bun run activity:audit --shape` prints, per level, how many topics conform to each rule and which
rules each topic misses. It reports and never fails; a rule moves into `bun run validate` only once
its count of deviating topics is zero. The bands are the named constants in `SHAPE_BANDS`
(`packages/content/src/topic-shape.ts`) and are retuned there, from the report's distributions.

| Step on the page | Rule id | The target |
| --- | --- | --- |
| Üben | `core` | exactly one Grundübung of 8–15 items |
| Üben | `extension` | at most one extension set, for one named extra contrast or subskill |
| Anwenden | `application-count` | exactly one application set |
| Anwenden | `application-size` | 5–12 items |
| Anwenden | `application-written` | written production only: no listening, speaking or document item; at least 2 `translate` and 1 `write` |
| Aufgaben | `task-hoeren` | a Hören task |
| Aufgaben | `task-sprechen` | a Sprechen task |
| Aufgaben | `task-schreiben` | from A2: a Schreiben task |
| Aufgaben | `task-lesen` | a Lesen task wherever the topic carries a document |
| Gezielt wiederholen | `remediation` | at most 2 sets, each of at most 18 items, each for a confusion named by learner evidence |
| whole topic | `total` | 25–45 teaching items (pretest and probes are not counted) |

Why these and not more: the first three steps are what every topic teaches, in the order
[ADR 0019](../adrs/0019-a-topics-exercises-are-three-steps.md) fixes; one set per job keeps the page
readable and stops a topic growing by accretion; a task per skill is what makes Aufgaben more than
Hören; and remediation is the only step whose size follows the learner, so it is capped rather than
prescribed.

Converge in this order, because each step makes the next one measurable:

1. **Split the mixed application sets.** Move listening and speaking items out of Anwenden into task
   sets with their `skill`, and shorten `MIXED_APPLICATION_PENDING` as each set leaves it. No new
   German is written; `application-size` and `task-sprechen` are read again only after this.
2. **Merge over-split remediation** where a topic holds more than two drills.
3. **Fill thin topics** up to the `total` band — new items, authored and reviewed as any others.
4. **Add Schreiben tasks** from A2 upward.

---

## Lesson cycle (required)

Each topic implements **pretest → model → explanation → scaffold → fade → transfer → delayed check**:
1. The pretest is diagnostic generation, not practice.
2. The article/readings provide a comprehensible model with maximal support.
3. Topic-owned practice begins blocked and explanatory.
4. Mixed training removes hints and interleaves only after the article was opened.
5. At least one fresh-context production task (`translate` or `write`) checks transfer.
6. Checkpoints/probes use separate roles. Probe **items** never re-enter ordinary
   training (`trainableRoles` in `training.ts`); probe **results** deliberately do —
   a wrong probe attempt raises its focus tag's `weakFocuses` error rate like any
   other attempt, on purpose (docs/adrs/0003-the-evidence-model.md).

## Decision rules

What a progress read may and may not trigger:

- Repeated plausible rejected German triggers answer-key review, not automatic acceptance.
- **No rendering joins `accept` merely because it is grammatical in isolation.** The strongest-looking
  candidates usually change definiteness (`den` → `einen`), communicative meaning (`wo ist` →
  `wie komme ich`) or assert a narrower physical state (`ist` → `steht`). Revisit a rejected
  rendering only when a new, revision-matched attempt supplies evidence.
- A drill requires errors across multiple items plus recent or probe evidence.
- Two failures on one competence or confusion trigger lesson or drill review; one triggers
  inspection.
- Two productive-direction (`x-de`) lapses on one lexeme trigger review of its forms, contrast and
  context.
- Optional content, document viewing, reference lookup and receptive Wortfeld entries never become
  mastery evidence or cards.

## Drills from progress (the personalization loop)

1. Run `bun run progress:audit --profile <slug>` — **never Read the raw snapshot**; the files run 300 KB+ and the audit already aggregates everything below (folders are named after the learner's chosen profile; the historical folder here is `progress/vitaly/`). Attempts carry a `focus` tag — the audit's focus-signal table applies the `weakFocuses` logic (`src/lib/weakness.ts`: last ~30 attempts per focus, weak = ≥4 attempts and ≥35% errors) and its lapse tables surface cards with high `lapses`. Use `--item <set-id>:<item-id>` for focused evidence on one item. The full procedure, including the triage-first rule, is the `progress-review` skill.
2. Diagnose via the weak focus tags, not individual failed items — the tag names the confusion (e.g. `haben-sein`, `dativ-pronomen`). For untagged failures, infer the confusion from `given` vs the answer key.
3. Write a drill set targeting that confusion; give every drill item the matching `focus` tag (so future snapshots keep measuring it) and attach the set to the relevant topic's `exercises` list.

**Grading rulings live in `data/grading-decisions.yaml`** (`gradingDecisionSchema` in `packages/schema/src/index.ts`; loader and checks in `packages/content/src/grading-decisions.ts`). The audit's grading-review queue is derived from the attempt log and has no memory, so a ruling must be committed or the same rendering returns for review forever: each entry names the `item` (`<set-id>:<item-id>`), the rejected `given` (matched via `normalizeTranslation`), one of three `decision`s, and a dated linguistic `note` — record drill-worthy confusions in the note as "drill note: …", drill authoring reads them. **accept** (correct, target-preserving German) and **constrain** (good German that bypasses the target) keep the attempts excluded from the focus signals — they were never the learner's grammar errors — and are paid for in the same change: an `accept` must pass today's grader (validator-enforced), so either the scorer's slip-forgiveness already covers the rendering or the item's `accept` list gains it with a `revision` bump; a `constrain` adds the bilingual `instruction` constraint, same bump. **confirm** (the rejection was right) lifts the exclusion, and the attempts re-enter the signals with attribution **recomputed under today's grader** — never the stored historical tag, which may come from an older scorer and would inject exactly the false entry the weakness signal must not contain. `bun run validate` hard-fails a ruling whose item does not exist or whose `accept`-ruled rendering today's grader still rejects; a ruling that matches nothing queueable is an orphan and only warns — orphans happen when content or normalization evolves. Never author a drill from a pre-triage weak-focus table: rule the queue first, rerun the audit, then read the table.
