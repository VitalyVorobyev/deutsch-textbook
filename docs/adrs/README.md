# Architecture Decision Records

An ADR records a **foundational decision**: one that a new contributor must know before changing
the system, that holds after the code moves, and whose reversal would change what the product is.
It states the decision as it stands, with the forces behind it and the costs accepted.

**What is not an ADR:**
- an incident fix or its post-mortem — the mechanism goes in `architecture/`, and the lesson in a
  test;
- an operational runbook — it lives with its subsystem;
- a feature spec;
- a direction still under discussion — that is a [proposal](../proposals/README.md).

If a record needs function names, constants or line numbers to make its point, it is in the wrong
place.

## Format

Every ADR is one file, `NNNN-<slug>.md`:

1. **H1 title**: `ADR NNNN: <the decision, stated as a rule>`.
2. **Status line**: `Status: accepted · YYYY-MM-DD`, or `superseded by NNNN · YYYY-MM-DD`.
3. `## Context`: the situation and the forces that made a decision necessary.
4. `## Decision`: what was decided, as the rule it is.
5. `## Consequences`: the guarantees bought, the costs accepted, and what the decision
   deliberately does not do.

Keep one under ~80 lines. Link operational detail; do not carry it.

## Numbering and change

Four digits, zero-padded, next free number. **Never reuse a number.** An accepted ADR is not edited
for substance: a changed decision is a new ADR that supersedes it, and the old one's status line
names its successor. Fixing a broken link or a typo is not a change of substance.

Every `ADR NNNN` mention anywhere in the repository must name an existing record, and
`tests/docs-links.test.ts` fails if one does not.

## Index

| ADR | Decision |
| --- | --- |
| [`0001`](0001-repository-is-the-content-database.md) | The repository is the content database |
| [`0002`](0002-topic-manifests-and-learning-activities.md) | A topic is one manifest, and its exercises are organised as learning activities (its lesson shape superseded by 0016, its page grouping in part by 0019) |
| [`0003`](0003-the-evidence-model.md) | What counts as learning evidence, and what never does (its never-synced exam simulator store superseded by 0028; its table extended by 0029 and 0031) |
| [`0004`](0004-completeness-is-evidence-contracts.md) | Course completeness is a set of evidence contracts against named anchors |
| [`0005`](0005-explanation-languages.md) | Explanations are authored per language, and B1 reads German first |
| [`0006`](0006-local-first-durable-learner-state.md) | Learner state is local-first, and the store never fails silently |
| [`0007`](0007-opaque-snapshot-sync-and-approval-accounts.md) | Sync stores opaque snapshots, and an account grants nothing until approved (its account-page placement superseded by 0022) |
| [`0008`](0008-delivery-static-site-desktop-shell-worker.md) | The course ships as a static site, a thin desktop shell and one Worker |
| [`0009`](0009-third-party-and-official-material.md) | What third-party and official material may enter the repository |
| [`0010`](0010-editorial-tools-are-separate-apps.md) | *Superseded by 0012* |
| [`0011`](0011-shared-ui-from-vitavision-packages.md) | Shared UI comes from the `@vitavision/*` packages, and each app's identity is a theme |
| [`0012`](0012-editorial-tools-and-the-tonwerk-studio.md) | Editorial tools are separate applications over the checkout, and Tonwerk is one studio whose shell owns its engine (its approval clause superseded by 0013) |
| [`0013`](0013-designed-voices-and-automatic-publishing.md) | The course speaks in designed synthetic voices on one model, and its audio publishes on automatic QA |
| [`0014`](0014-material-governance.md) | Every kind of material has one owner, one review state that expires, and one shared queue (its provenance clause superseded by 0015) |
| [`0015`](0015-review-is-reading-provenance-is-decisions.md) | A review records what the owner read, and provenance records only the decisions the owner made |
| [`0016`](0016-lessons-are-tasks-and-a-cast-carries-them.md) | A lesson is a sequence of tasks, each built on one stimulus, and a recurring cast of people carries the stimuli (its first four names superseded by 0017, its walk-on voice pool by 0018, its frozen-identity clause in part by 0019, its never-decoration clause in part by 0021) |
| [`0017`](0017-the-first-four-are-the-lena-serials-cast.md) | The first four cast members are the Lena serial's own people: Lena, Mira, Timo and Frau Kern (its voiceless Frau Kern superseded by 0018) |
| [`0018`](0018-the-twelve-roster-voices-are-the-whole-pool.md) | The twelve roster voices are the whole pool; Frau Kern speaks with the anna-keller voice |
| [`0019`](0019-a-topics-exercises-are-three-steps.md) | A topic's exercises are three steps — Üben, Anwenden, Aufgaben — with one kind of work per set, and an item may move between sets with its history (its always-open presentation superseded by 0020) |
| [`0020`](0020-a-topics-exercises-are-one-path.md) | A topic's exercises are one path: a step header, one set on screen, the Grundübung marked as the set that counts |
| [`0021`](0021-a-scene-of-the-cast-may-open-a-serial-episode.md) | A scene of a cast member may open a serial episode, showing nothing a question asks about; the portrait keeps its one job (its fixed-square clause superseded by 0023) |
| [`0022`](0022-the-account-is-its-own-page-fortschritt-is-one-page.md) | The account is its own page, `/konto`; Fortschritt is one page that describes learning only |
| [`0023`](0023-a-scene-has-room-at-the-head-of-its-episode.md) | A scene has room at the head of its episode: large, its box reserved, served in two sizes |
| [`0024`](0024-b2-denominators-are-compiled-from-free-sources.md) | B2's denominators are compiled from free sources, and a syllabus is reported as counts, never a percentage |
| [`0025`](0025-b2-structures-are-held-against-three-syllabi.md) | B2's structures are held against three syllabi; a lower row claims what a B2 book repeats |
| [`0026`](0026-a-cast-voice-is-shown-under-its-characters-name.md) | A cast voice is shown under its character's name; its id follows at the recast |
| [`0027`](0027-a-learners-report-travels-with-the-snapshot.md) | A learner's report of a mistake is learner state, and it reaches the shared queue with the snapshot |
| [`0028`](0028-an-exam-run-is-learner-state-and-travels-with-the-snapshot.md) | A finished exam run is learner state, and it travels with the snapshot |
| [`0029`](0029-pattern-cards-are-a-second-card-family.md) | Pattern cards are a second card family, scheduled beside vocabulary and counted apart; card evidence only (its fresh-card order set by 0030, its fixed daily ration superseded by 0032, its list of kinds and its levels amended by 0034) |
| [`0030`](0030-new-pattern-cards-follow-weak-focuses.md) | New pattern cards follow the learner's weak focuses, and every kind keeps a floor |
| [`0031`](0031-heute-offers-one-entdecken-piece.md) | Heute offers one Entdecken piece a day, and a piece read to its end is remembered only to not offer it again |
| [`0032`](0032-the-learner-chooses-each-card-familys-daily-budget.md) | The learner chooses each card family's daily budget, and the session's card steps follow it |
| [`0033`](0033-a-sentence-transformation-is-a-muster-kind.md) | A sentence transformation is a fourth Muster kind, `umformung`: the frame shows source German and gaps the clause a connector governs; its entries name the focus tags that pull them |
| [`0034`](0034-endings-and-prepositions-are-muster-kinds.md) | Endings and prepositions are Muster kinds, `deklination` and `praeposition`: the gap is a whole phrase put into its case, or a preposition with its article; Muster levels run from A1 to B2 |

The first eleven were accepted on 2026-10-18. They restate, as one foundational set, the decisions
of an earlier series of 22 records. That series is in git history (`git show bae038e:docs/adrs/`),
and none of it is in force except as restated here.
