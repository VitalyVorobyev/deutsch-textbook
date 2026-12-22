# Roadmap

Where the course is going and the gates in front of it. The [backlog](backlog/README.md) owns
executable work, [proposals](proposals/README.md) own directions not yet decided, and the
[curriculum contract](curriculum/a2-b1.md) owns identities.

## Product direction

Deutsch-Atlas is a local-first German course. Its success criterion is delayed retention and
transfer to a new context, not content volume or page views. The learner aims at B2. Five
boundaries hold throughout:

- recommendations are soft and never lock deliberate exploration;
- input, retrieval, interaction and production are distinct learning touches;
- optional documents, references and illustrations create no mastery and no review debt;
- progress claims come from current instruments and reproducible commands
  ([ADR 0003](adrs/0003-the-evidence-model.md), [ADR 0004](adrs/0004-completeness-is-evidence-contracts.md));
- content quality and CEFR discipline outrank feature count.

## Where it stands

A1, A2 and B1 are authored and their denominators closed. The current figures are the commands
listed in [`data/CLAUDE.md`](../data/CLAUDE.md) and [`content/CLAUDE.md`](../content/CLAUDE.md) (`coverage.ts`, `grammar-coverage.ts`, `structures.ts`,
`themen.ts`, `handlungen.ts`). Every B1 topic has had its topic-quality pass, and every B1 article
reads German-first with an English translation of the German text and its explanations in English,
Russian and Ukrainian; the German text itself is not translated into Russian or Ukrainian. Shipping the catalogue was never a claim that a competence was retained.

**B2 is open by the owner's ruling, not by the retention gate.** When it was opened, `translate`
stood at 47% and the readable competences at ≥80% retention at 8 of 24 in A1, 14 of 46 in A2 and
9 of 35 in B1 (`bun run progress:audit --profile vitaly`, snapshot 2026-11-21). The gate below is
still read, and a miss still opens revision work.

## Horizons

The work is done by the team in [`team.md`](team.md). Each step below is one pull request or a short
row of them, and each leaves `main` complete. A finished step is deleted here; `git log` keeps it.

### Now: repair, then complete

1. **Plain language.** The explanations grew a private jargon that no Russian or Ukrainian reader
   would use, and the English drafts are its source. It goes, surface by surface, from the German:
   false statements first, then B1 explanations, A2, B1 articles, B1 vocabulary notes
   ([`authoring/explanation-style.md`](authoring/explanation-style.md), C6-1, P25-10). The open
   findings on a file are settled when its wave reaches it (`bun run queue --all`).
2. **What the denominators do not see.** The inventories read complete and still miss points a
   learner needs every day: choosing between *ein*, *der* and no article; *meiner, keiner, welche*
   without a noun; *doch* as an answer; producing a date; pronunciation.
3. **Production.** Selection and recognition hold; building a German sentence around a taught
   structure does not (`bun run progress:audit --profile vitaly`, the `translate` score and the
   *readable competences at ≥80%* lines). Cards for adjective endings and word order (CON-17), and
   sessions that lean toward production where selection is already safe.
4. **B2 at the exam's length.** The shipped units ask for short texts and short turns; the exam asks
   for about 150 written words, a structured talk and a discussion. The template grows first, then
   the shipped units, then the units still open.
5. **The rest of the B2 path**, one unit per pull request
   ([`curriculum/b1-b2.md`](curriculum/b1-b2.md), CON-11), with a monologue and a discussion of
   three among their recordings.
6. **Exam practice** at B1 and B2 with original sets (CON-5).
7. **Finding things.** Search, a list of the readings, and reference pages for the passive and word
   order (F-2, APP-2, APP-5).

### Next

- **The task shape in A1–B1** ([ADR 0016](adrs/0016-lessons-are-tasks-and-a-cast-carries-them.md),
  CON-10), in batches of three topics. Each conversion clears its topic's recasts (TON-6) and
  continuity places (CON-9). It starts with the audit read of the converted topics.
- **Narration and the recast** (TON-5), so that each recording is synthesised once more and no more.
- **The unread half of the corpus.** Many material files are drafts the owner was never handed
  (`data/review-ledger.yaml`; a file with no row). They go to Redaktion's inbox in small batches,
  the most-used topics first, so that the inbox is never a wall.
- **One rule, one module** in the validator (WS-1), because every content rule lands in one file.
- **The evidence desk** in Redaktion (RED-4).

### Later, and only on evidence

A trainer for the learner's own errors ([proposal](proposals/language-workout.md)), the learner app
on lab-ui ([proposal](proposals/ui-on-lab-ui.md)), and the items under *Deferred* in the
[backlog](backlog/README.md#deferred). Each needs a measured need first.

### Rhythm

- **Every session** opens with the `atlas` skill: the queue, the audit, the disk, the next step.
- **Every wave of material** is read by `course-reviewer` before it ships.
- **After every batch of merges** the `steward` checks that the documents still tell the truth.
- **Every release** follows a batch, when the owner asks for it.
- **Every three weeks of study** the retention tables are read again before a new mechanism is built.

## Tools at full power

**Redaktion** is done when an editor can locate a grammar line, follow its course evidence, edit
YAML and MDX with conflict protection, read local and corpus diagnostics, see every kind of
material with its owner and its review state, review what Claude changed and file findings into
the shared queue ([ADR 0014](adrs/0014-material-governance.md)), in the packaged macOS app. The open milestones are in
[`backlog/redaktion.md`](backlog/redaktion.md).

**Tonwerk** is done when it starts as one app and a scene goes from script to published audio
entirely in the UI and the engine's publish command. That means a roster with stable voices, a
library of everything it made, edits on a timeline that only ever change the scene document,
every explanation half editable, renders measured and approved by exact bytes, and no CLI-only
step left except installation and publishing. Content-level characters follow once the tracks
are good enough to carry them. The open work is in [`backlog/tonwerk.md`](backlog/tonwerk.md).

## Retention gate

A competence is readable only after at least three delayed attempts. The A1 gate passes when at
least 80% of readable competences retain the graded target and the free-production channel reaches
70%.

```sh
bun run progress:audit --profile vitaly --project <date>   # can the gate be read by then?
bun run progress:audit --profile vitaly                    # what the evidence says now
```

Engagement, same-day accuracy and page views cannot substitute for either. **A miss opens revision
work; it does not stop authoring**, because applied literally the rule would halt the curriculum on
evidence that covers part of a level.

## Standing streams

These are not scheduled; they continue as authoring windows allow:

- **Learner app on the phone.** The daily loop runs on the phone. Open items: navigation and
  touch targets ([`backlog/learner-app.md`](backlog/learner-app.md)).
- **Cross-links, Referenz and readings.** Every "see also" edge is derived from data, never
  hand-maintained ([ADR 0001](adrs/0001-repository-is-the-content-database.md)).
- **Semantic learning visuals.** Generated scenes only where physical context helps;
  deterministic HTML/SVG for grammar, sentence topology and time.
- **Entdecken and documents.** Authentic tasks, explicit provenance, no completion state.
- **Language quality.** EN/RU/UK/DE parity, and the calque review.

Two constraints hold across all of them:

- Add a semantic figure only when a named relation is clearer spatially than in prose or a table.
- Keep the authentic-document and extensive-reading streams growing without turning exploration
  into obligation.
