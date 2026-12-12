# data/ — instruments, anchors and official material

Claude Code loads this file when you work in this directory; the root [`CLAUDE.md`](../CLAUDE.md) applies too. Grading rulings (`grading-decisions.yaml`) follow the drills-from-progress procedure in [`content/CLAUDE.md`](../content/CLAUDE.md).

**`review-ledger.yaml` records who read each material file, at which bytes** (ADR 0014). Claude
writes `claude-reviewed` rows only through `bun run review:claude`; `owner-reviewed` rows come only
from Redaktion's Prüfen action and are never written by hand. → the `pr-cycle` skill

**`redaktion-queue.yaml` is the conversation with the owner** (ADR 0014). It is written only by
Redaktion, Tonwerk's Hörprobe and `bun run queue`, all through `@da/content/queue`, never by
hand, and a resolved entry is closed in the PR that resolves it. Its `reports_filed` list holds
every in-app report ever filed and is never shortened, or a closed report would be filed again
(ADR 0027). → the `pr-cycle` skill

**`speaker-registry.yaml` holds every speaker who is not cast, and the cast's open debts** (ADR 0016): roles, legacy names, places awaiting a continuity check, recordings awaiting a recast. Each list only shrinks, and `tests/characters.test.ts` holds the ceilings; lower a ceiling in the change that clears an entry, and raise the recast ceiling only in the change that gives a cast member a voice. → [`packages/content/src/characters.ts`](../packages/content/src/characters.ts)

## Commands

- `bun run exam:ingest` — turn the **local-only** Goethe exam materials (`docs/GeotheInstitute/`, gitignored) into `public/exams/` (also gitignored); nothing it reads or writes may enter the repo. A module's `cues:` are proposed by `bun scripts/exam-cues-scan.ts <setId>/<module>` and **verified by ear before pasting**. → [ADR 0009](../docs/adrs/0009-third-party-and-official-material.md) · [`docs/architecture/exam-trainer.md`](../docs/architecture/exam-trainer.md)
- `bun run lid:import` — the official **Leben in Deutschland** bank (Bayern, 300 + 10) into `data/lid/bank.yaml` + `public/lid/`, **committed** (Anlage 1 of the EinbTestV, §5 UrhG) except five credited press photos, which stay `withheld`. **Never hand-edit the bank**; a re-import that changes a correct answer stops until accepted. `--check --crosscheck --pdf <file>` re-derives the answer-key evidence. LiD progress has its own store key and snapshot v8 — never `cards`/`attempts`. → [ADR 0009](../docs/adrs/0009-third-party-and-official-material.md)
- `bun scripts/structures.ts <A1|A2|B1> [--unclaimed-only] [--beyond]` — does the inventory contain every structure the published standard lists? Each entry of `data/strukturenlisten/` is `claimed`, **`unclaimed`** (a hole) or **`beyond`** (a row citing no source — legitimate, but visible). **Read the `[audience]` line before the percentage**: the free A2 list is *Fit in Deutsch 2*, a teenagers' exam; the adult production standard for A2 and B1 is the cumulative DTZ Prüfungshandbuch. Say `100% des DTZ-Inventars`, never "all conceivable B1 grammar". → [`data/strukturenlisten/README.md`](../data/strukturenlisten/README.md)
- `bun scripts/handlungen.ts <A1|A2|B1> [--unclaimed-only] [--beyond]` — the same question of the can-dos: do the 245 `outcomes` contain every communicative function the standard expects? (122 cite one.) `beyond` is expected here and is not a gap. → [`data/handlungslisten/README.md`](../data/handlungslisten/README.md)
- `bun scripts/themen.ts [A1|A2|B1|B2] [--unclaimed-only] [--beyond]` — is the course *about* what an adult in Germany needs to talk about? The claimant is a topic manifest. Read a hole as **topic-level**, never lexical. **The assignments are editorial**: an under-claim manufactures a hole exactly as an over-claim manufactures coverage. → [`data/themenlisten/README.md`](../data/themenlisten/README.md)
- `bun scripts/anchor-check.ts [<source-id>] [--unaccounted]` — holds a transcribed anchor against its PDF: a `de:` label with a word the page lacks is a fabrication, one shaped like a sentence a leaked example. **Run it whenever a `data/*listen/*.yaml` changes** — no other gate sees either. The PDFs are local-only, so an absent source **skips**. → [`data/strukturenlisten/README.md`](../data/strukturenlisten/README.md)
