# Authoring an exercise item

The per-item-type contract, lifted out of [`CLAUDE.md`](../../CLAUDE.md) because you can only reach
it once you already know you are authoring an item. CLAUDE.md keeps the one-line rule; this file
keeps the mechanism and the measurement that produced it.

Almost everything here is enforced by `bun run validate`. Where a rule is *not* checkable — where
it is a question about meaning — the text says so, and it is then on the author.

## Contents

- [Identity and revision](#identity-revision-and-item-types)
- [Item types and their contracts](#identity-revision-and-item-types)
- [`key_tokens` — the tokens the focus tag grades](#item-mix-validator-enforced-per-topic)
- [Focus-evidence predicates](#focus-evidence-predicates)
- [Item mix](#item-mix-validator-enforced-per-topic)
- [Task sets](#task-sets)
- [Placement sets](#placement-sets-the-entry-test)
- [Vocab entries](#vocab-entries)
- [Muster entries](#muster-entries)

---

## Identity, revision and item types

- Topic `id` must equal the filename; kebab-case ASCII (no umlauts in ids/slugs).
- `prerequisites` reference topic ids; keep the graph acyclic; update `content/atlas.yaml` in the same change.
- Exercise refs are path-ids like `a2/perfekt-haben-sein` (relative to `content/exercises/`, no extension).
- Exercise item ids are stable. Increment `revision` only when prompts, accepted answers, scoring, outcomes or focus semantics change. Explanation-only polish does not require a bump. Never replay an attempt whose revision is absent or different.
- **Determinacy, across every type: an item may never grade which word the author had in mind.** The five faces it has worn so far, each found by a learner producing correct German and being told it was wrong:
  - a **cloze** gap asking for a lexical verb with nothing naming it — validator-enforced (below);
  - a **`translate`** item whose every accepted rendering pins one of two interchangeable connectors — «потому что» is exactly as ambiguous as *because*, and *denn* (V2) and *weil* (verb-final) both render it. Validator-enforced over a curated group list (`INTERCHANGEABLE_CONNECTORS` in `scripts/validate.ts`), because *whether the instruction names it* is the one part of the `constrain` judgement a machine can check. **Which way to resolve it depends on the tag:** where the connector carries the `focus` (`verbzweit` is *about* the verb staying in position 2 after *denn*; `nebensatz-verbende` is defined as verb-final *in a weil-clause*) name it in the bilingual `instruction`; where it is carrier material (`hoeflich-konjunktiv` grades *würde gern* and does not care what follows) add the sibling rendering to `accept` instead. Constraining an item that did not need it is the same defect pointed the other way — it narrows real production for nothing;
  - a **`table`** row whose `given` stub ends in an ellipsis, where the learner cannot see whether the word the stub just handed over belongs in what they type. **A trailing `…` in a `given` cell declares a continuation prompt**, and the answer key continues it: `Ich komme nicht, weil …` + `weil ich heute arbeite` reads back as *weil weil*, and the key is the model answer shown after a miss. Validator-enforced, keyed on the ellipsis precisely so a paradigm table — where Nominativ `die` and Akkusativ `die` are both genuinely `die` — is untouched; write the pattern without an ellipsis if you mean a morphological placeholder (`Superlativ: am` beside `besten`).

    **The learner is not held to that choice, and this is the one case in this list where the fix was not an authoring rule.** `TableFill` draws cells as independent `<td>`s, so nothing on screen joins the stub to the input — an authoring contract cannot reach the ambiguity, and picking a side just moves it. `a2/verbindungen-folgen:table-drei-wortarten` graded the connector *in* at revision 1 and *out* at revision 2 and returned a false 0/3 both times, from a learner whose word order was right in all three rows on both occasions. So `acceptedCellAnswers` (`src/lib/table.ts`) accepts the answer with or without the stub's trailing word, derived from the stub rather than authored — nothing to add per item, and `validate.ts` imports the same function so the two cannot disagree about what was handed over.

  - a **`translate`** item that is determinate in one prompt language and not in another. `prompt_en` and `prompt_ru` are the same sentence written independently (below), and independence means they do not carry the same information: **Russian and Ukrainian mark no definiteness on a bare noun**, so «Завтра я куплю лампу» leaves both *eine Lampe* and *die Lampe* open where *Tomorrow I am buying a lamp* does not. `a1/akkusativ:uebersetzen-lampe` rejected `Morgen kaufe ich die Lampe` from a learner reading Russian, and the grading-review ruling that upheld it quoted the English prompt — because `scripts/progress-audit.ts` printed only that half until 2026-08-03. Resolve it the same way as the connector case, by the same test: definiteness is carrier material under `focus: verbzweit`, so the sibling determiner joins `accept` (closed over the word-order alternates the item already has). Where the underdetermined element *is* the focus, the German has to be reachable from the prompt the learner sees — fix the prompt, not the accept list. **Not validator-enforced**, deliberately: whether a bare Russian noun leaves a German determiner free is a semantic judgement with no closed group to check against, unlike `INTERCHANGEABLE_CONNECTORS`. The check that exists is authorial — read `prompt_ru` and `prompt_uk` and ask what each of them fixes.

  - a **`translate`** item whose Russian or Ukrainian prompt addresses someone as «вы» / «ви». Lower-case it is as much *ihr* as *Sie*. **Where the answer is *Sie*, write the polite pronoun with a capital — «Вы», «Вам», «Ваш»; «Ви», «Вам», «Ваш»** — and leave it lower-case where the answer is *ihr*. Not validator-enforced: a sentence-initial pronoun is capitalised either way.

  **This class hides behind curriculum order — and behind the reviewer's own language.** `a2/arbeit-beruf` teaches *denn* and its article says *weil* "comes later", so on the topic's own page the task really is determinate. Mixed training then serves the item stripped of that context, months after *weil* was taught. **An item is determinate only if it is determinate when served alone, in every prompt language it ships** — that is the test to apply, because interleaving guarantees the first and the learner's Lernsprache guarantees the second.
- **The `translation` must not answer the question.** It is on screen before the answer in every
  multiple-choice, reading, listening, cloze and order item. When the item asks what a German text,
  phrase or form means, keep that German in the line and translate only the question („Der Strom muss
  nicht abgemeldet werden.“ — *What does that mean?*). When the instruction already asks the question,
  leave the line out. Never put the reason for the answer there: that is `explain`.
- Cloze gaps: `{{answer}}` or `{{answer|alternative}}` inline in `text`. **A gap that asks for a lexical verb must be cued**: name the infinitive — inline after the sentence (`Der Zug {{fährt}} um acht Uhr {{ab}}. (abfahren)`) or in the `instruction` — or give the item a `translation`. Where the gap's answer *is* the infinitive (`Wir möchten am Samstag {{einkaufen}}.`) a bracket would print the answer, so give the translation. Context that only one verb fits is not a cue the gate can see; give such an item a translation too. `Ich ___ am Samstag ___.` graded *mitkommen* as a `trennbar-wortstellung` failure when the learner's bracket was perfect; the competence is the bracket, never guessing which verb the author had in mind. Auxiliaries and modals (`habe`, `ist`, `muss`) and grammar-word gaps (articles, prepositions, endings) are determined by their sentence and need no cue. **A gap whose first answer is three or more words is a phrase and must be cued** — a bracket after the sentence naming its base words (`Die Reparatur hat {{über drei Tage}} gedauert. (über + drei Tage)`), an `instruction` naming them, or a `translation`. `bun run validate` enforces both rules (`packages/content/src/cloze-cues.ts`, which says what counts as a lexical verb, drawn from the vocabulary decks, and what counts as naming).
- `translate` items: `prompt_en` + `prompt_ru` (same sentence, written independently), `answer` (the preferred teaching model), optional `accept` list for **equally correct, target-preserving** German (e.g. fronted time phrase vs subject-first — both valid V2). `accept` is for real word-order/wording variants, **not** typo tolerance — typos are handled by the scorer, below. Audit the likely alternatives before shipping, but do not invent a second rendering where none is useful. A variant must preserve meaning, register, person, tense, and the competence the item measures: a `passen-dativ` item does not accept *Der Termin geht nicht* merely because it communicates the situation without demonstrating `passen` + dative. If the source admits a common paraphrase that bypasses the target, state the constraint in the bilingual `instruction` (*Use passen / Используйте passen*) rather than silently treating good German as a grammar failure. After submission the UI shows the authored alternatives; on a miss it diffs against the closest authored rendering, so valid learner choices such as fronting are never presented as errors merely because `answer` uses another order.
- **`key_tokens` on a `translate` item — the tokens whose exact form the item's `focus` grades.** `packages/grading/src/production.ts` is the one rule for scoring a typed sentence, and it exists because a translate item asks for a whole sentence: one mistyped character used to sink it *and* be recorded as a failure of the grammar it drilled. Two rules:
  1. A one-token near-miss (Damerau-Levenshtein ≤ 1) **outside** `key_tokens` is a spelling slip: the learner is shown the correction, the attempt scores **correct**, and no focus error is logged. Closed-class words (`den`/`dem`, `ihn`/`ihm`, `einen`/`einem`) are never forgiven — they are one edit apart *and* they are exactly what the taxonomy grades, so a swap there is a choice, not a slip. A non-word (`do` for `du`) still counts as a slip: it cannot have been chosen.
  2. A real failure is attributed to `focus` **only when a token that tag grades is what diverged**. Otherwise the attempt is logged wrong but *unattributed*. An honest gap in the weakness signal beats a false entry in it — `weakFocuses()` drives training priority and drill authoring, and a false tag sends both after a confusion the learner does not have.
  **Word order is graded through `key_tokens` like everything else — pin every word whose position the tag decides, in `answer` and in every synonymous `accept` rendering.** A displaced token is not a missing one, and the scorer asks both questions: is an expected word absent (an alignment diff), *and* did something else land in a slot the item grades (a positional check against the accepted rendering the learner came closest to). Only the second one sees a transposition, and it only sees it if the moved word is pinned. So for a bracket or verb-final rule, pin **both ends**: `muss` **and** `arbeiten`, `kann` **and** `schwimmen`; if an accepted rendering substitutes *schauen* for *sehen*, pin both infinitives. Pinning the finite verb alone is the classic mistake — in *Ich kann gut schwimmen* the modal never moves, so `key_tokens: [kann]` grades the one word the error leaves in place, and the collapse the tag exists to catch is logged wrong but **unattributed**. Declare the tokens the tag is about: the auxiliary **and every accepted participle** for `haben-sein` (a Perfekt item grades both halves of the tense), the case-marked article for `dativ-artikel`, `gern` for `gern-moegen`. The validator rejects a `key_tokens` entry that does not occur in any authored rendering; it also applies the uniqueness guard to `answer`, or to the accepted rendering that introduces an alternative-only token.

  **Do not "solve" a placement item by pinning nothing.** The reasoning is seductive — a reordered sentence changes at least two positions, so rule 1 could never mistake it for a typo, and with no pins the collapse still gets attributed. It is measurably wrong: with `key_tokens` empty the scorer blanket-attributes *every* real error to the tag (`graded.size === 0` in `gradeTranslation`), so an unrelated fumbled noun in a `trennbar-modal` item is logged as a Satzklammer failure. Reviewed one by one against this repo's attempt log, dropping the pins changes 54 attributions — and **52 of the 54** are errors belonging to a *different* tag than the item's (a fumbled article in a `trennbar-modal` item, a mis-built participle in a `praeteritum-sein-haben` item, a nominative-for-accusative pronoun in a `konjunktionaladverb-inversion` item whose inversion is perfect). So the pins cost **5** wrong attributions and buy back **52**. Pin both ends.

  **A `key_token` is matched by string, not by position** (`graded` in `packages/grading/src/production.ts`), so if the word occurs **twice in the rendering that defines it**, the tag grades *both* occurrences. `Tom hängt die Uhr über die Tür.` with `key_tokens: [die]` grades the accusative *object* article as well as the directional one — and a learner who writes `der Uhr` is then logged as a `wo-wohin` failure, which is not the confusion they had. **`bun run validate` rejects this** in `answer`, and likewise when an alternative-only token repeats in the accepted rendering that introduces it. Rewrite the sentence so the graded token appears once (`Tom hängt den Kalender über die Tür.`), or pin a different word that is unique — tokens are whole words, so a multi-word phrase cannot be pinned. Where the repetition is genuinely the same decision twice, it is still worth splitting: the item would otherwise weigh one confusion twice as heavily as its siblings. A false entry in the weakness signal is worse than a missing one: it sends training and drill authoring after a confusion the learner does not have.

  **The match also folds case at sentence heads**, because there capitalization is orthography, not grammar: a pinned lowercase token is graded when it stands capitalized at the head of *any* sentence of a rendering (not just the first — a two-sentence `accept` has two heads), and a pin capitalized at a sentence head derives a lowercase twin that matches **anywhere**. So the string your pin grades is bigger than the string you wrote: `Nach der Arbeit gehe ich nach Hause.` with `Nach` pinned grades the *nach* of *nach Hause* too. The validator asks the grader itself (`gradedTokenPositions`) and **fails any rendering whose graded positions outnumber the pins**. When the extra occurrence really is the same decision twice (an `accept` that repeats the pinned auxiliary after *und*), declare it by pinning the token once per intended slot — `key_tokens: [sind, sind, geflogen, geblieben]` — which changes nothing in grading and tells the guard both slots are meant. Mid-sentence capitalization is never folded: `Sie` and `sie` stay different words.

  **The learner's own lower-case sentence head is folded too.** `gradeTranslation` grades the typed sentence with every head capitalized (`capitalizeSentenceHeads`), so *wenn ich Zeit habe, …* for *Wenn …* is a spelling note even on a pinned token, not a miss charged to the tag the word was right for. The cloze and table graders do the same: a gap that opens a sentence or follows a colon (`clozeGapHeads`), or a cell whose key is a whole sentence or whose row label continues it (`acceptedCellAnswers`), matches with either case on its first letter. So a head gap needs no `{{Der|der}}` hand-patch; the three in A1 are harmless.

  **Only pin what the tag grades.** Attribution is all-or-nothing to the single `focus`, so a token that the tag is not about turns an unrelated error into a false entry under that tag: `focus: duerfen-muessen` with `key_tokens: [musst, kommen]` logs a fumbled lexical verb as a dürfen/müssen confusion; `focus: partizip2-form` pinning the auxiliary `habe` logs `bin`-for-`habe` — a `haben-sein` error — as a failure to build the Partizip II. The validator cannot check this (it is a question about meaning), so it is on the author.

  **The known exception, recorded rather than papered over:** pinning the participle for `haben-sein` (mandated above, so that a mis-built participle is not forgiven outright as a one-edit slip) does log a `partizip2-form` error under `haben-sein` — `Sie ist nach Spanien geflügen` has the auxiliary exactly right. That is the rule above being violated by the rule above it, and it is a real false entry, live in the log. It is left standing because the alternative — dropping the pin — scores a wrongly-built participle **correct**, which is worse. The fix is to let a token be pinned for *presence without attribution*; until `key_tokens` can say that, prefer the pin and know what it costs.
  `listen` (dictation) deliberately uses none of this for **scoring**: there, spelling *is* the drill, and a typo is a miss. But a `listen` item's `focus` is still a *grammar* tag, so `Listen.tsx` withholds **attribution** when the miss is unmistakably a spelling slip (one token off, one edit away, not a closed-class swap — `dictationSlip` in `packages/grading/src/production.ts`). Otherwise a learner who hears *Ich bringe dir einen Kuchen mit.* and types `Kuhen` would be logged as failing separable-verb word order. `den` for `dem` is still attributed: that is a choice, and it is exactly what a `dativ-artikel` dictation exists to grade.
- `table` cells: `answer` is the model shown after a miss; an optional `accept` list on an asked cell holds **other forms equally correct in that cell** — the long du-imperative *gehe* beside *geh*, never a typo, and never a form the grammar rules out (*nimm* has no *nehme*). `acceptedCellAnswers` (`src/lib/table.ts`) is the one reader: `TableFill` grades with it and `bun run validate` checks with it, rejecting an `accept` form on a given cell and one the cell already takes (the answer or an earlier form, up to case or the stub's word). A cell has no `key_tokens`, so every wrong cell is the item's `focus`, a typo in a copied word included: a slip allowance needs the cell to say which of its tokens are graded, and none can yet.
- `mc` has exactly one correct answer (`correct` = index into `options`).
- `match` pairs: a German↔German pair keeps plain strings; a meaning-side right is a `{en, ru, uk?}` record — never a mixed `"en / ru"` string, which no language mode can render and the parity/letter-set checks cannot see. A record's `en` is the pair's stable identity in the UI, so edit it as carefully as an answer.
- `listen` items (dictation): `text` is spoken via browser TTS and is also the canonical typed answer — keep it ≤ ~10 words at the set's level, write numbers as words (validate fails on digits), gloss nothing. Matching ignores punctuation but keeps case (noun capitalization is part of the drill); `accept` is for real spelling variants only.
- `audio-comprehension` items may name a reviewed recording: `recording: <artifact-id>` resolves
  `content/listening/<level>/<id>.yaml`. `source.turns` stays the item's script — it is what the
  recording was made from *and* the browser-TTS fallback — and the validator holds the two equal,
  so the desktop build (which ships the WAV) and the web demo (which does not) ask exactly the
  same question in different voices. Revise and reapprove the artifact; never hand-edit an item
  to match a new take. The transcript stays hidden until submission, replaying writes no attempt,
  and there is deliberately no second audio item type: single-choice is `mc`, ordering is `order`
  and dictation is `listen`, so a parallel response union would be a second place for every
  grading rule to be forgotten. Inside a [task set](#task-sets) the item carries neither `source`
  nor `recording`: the set's recording is its script.
- `speak` items: declare `mode: spoken-production|spoken-interaction`, a bilingual communicative `prompt` and `goal`, 2–4 bilingual self-check points (rendered as guidance on the compare screen, never as a gated form), and a concise German `model_answer`. Recording is optional and local-only; a stopped take auto-plays and the learner may re-record freely, including after seeing the model. Audio is never uploaded, persisted or automatically scored.
- Reading gloss markers: `[[German phrase::en gloss::ru gloss]]` inline in `text` paragraphs — three non-empty `::`-separated fields, or four with a trailing `uk` gloss (`[[de::en::ru::uk]]`), all-or-none per reading; every reading should gloss 6–10 phrases.
- Every exercise set declares `role: pretest|practice|drill|checkpoint|probe|placement`. Pretests are 3-item sets at `content/exercises/<level>/<topic-id>-pretest.yaml`, referenced via the topic's `pretest` field — never listed in `exercises`, never mixed into training, never counted as `Geübt`, and **never weakness evidence**. That last one was an oversight for months: `focusStats` keys only by `focus` and saw them, and since all 96 pretest items are `mc` — the format the pilot learner scores ~93% on — 91 easy recognition attempts sat in the denominators of a signal that exists to find *production* confusion. It changed the error rate of 27 tags and swapped a member of the weak set (`nebensatz-vorfeld` masked, `konjunktionaladverb-inversion` falsely raised). `isPretestAttempt` (`src/lib/weakness.ts`) now excludes them, in `focusStats` and in the audit's own table, and **the `-pretest` filename is validator-enforced in both directions** because an attempt records no role — the runtime predicate reads the suffix, so the convention has to be a checked contract.
- **Every topic owns exactly one `activity: core` set** (validator-enforced), and it is the manifest's
  explicit `primary_practice`. Array order does not choose it. The core is `role: practice`,
  `stage: geruest`, 8–15 items and the one required learner step. Every topic also owns a productive
  `activity: application`, `stage: transfer`; a listening-only transfer is useful input, but does
  not prove that the learner can use the material.
- **Purpose, stage and medium are different axes.** `activity` is `core`, `extension`, `application`,
  `task` or `remediation`. `stage` says scaffold/fade/transfer. The graph derives `medium: listening` from
  all-listening items and `medium: document` from a stimulus; neither is an activity. A two-question
  recording may be a complete task, while a two-item addendum with no independent job should
  be merged or retired. See [ADR 0002](../adrs/0002-topic-manifests-and-learning-activities.md).
- Every item declares `outcomes: [stable-outcome-id]`; ids, modes and domains live in `content/atlas.yaml`. Use `preview: true` only when an item intentionally uses a focus introduced later in the spine; the validator otherwise rejects curriculum-order leakage.
- Every exercise item should have an `explain` (bilingual) — it is shown on wrong answers and is where the teaching happens.
- Every exercise item that clearly drills one confusion gets a `focus` tag (kebab-case ASCII, validated against `/^[a-z0-9]+(-[a-z0-9]+)*$/`) from the canonical table below. Leave genuinely mixed or pure-comprehension items (dialogue matching, lexical MC) untagged. Attempts carry the tag into progress snapshots; weakness detection and training prioritization aggregate per tag.

---

## Focus-evidence predicates

A free-typed item (`translate`, `listen`) or an island with no pins (`cloze`, `order`, `table`)
may declare `focus_evidence`: regexes run against the normalized response (`normalizeTranslation`
— case kept, punctuation tokens dropped) that decide which misses its `focus` owns. An island's
response is the sentence the learner built: the cloze text with the typed gaps in place
(`fillCloze`), the assembled chips, or a table's asked cells joined by ` / ` in reading order
(`islandAttribution`, `src/lib/evidence.ts`). `failed` — any match is a failure of the tag; `retained` — all
matching is the tag surviving a miss elsewhere; anything else is `unknown` and logs no tag. The
evaluator is `evaluateFocusEvidence` (`packages/grading/src/evidence.ts`), shared by the islands,
the validator and the audit.

- **Where an item declares predicates, they decide, and they replace the other attribution.** On
  `translate` they replace `key_tokens`; on an island they replace "every miss is the tag's"; on `listen` an authored `failed` match also **beats
  `dictationSlip`** — one edit away is exactly what *etwas neues* and *etwas Neue* look like, and
  both are the `adjektiv-nomen` decision. So a predicate set restates the pins' failures (the
  pinned word missing, out of its slot) as well as the error it was written for, or those misses
  go `unknown`.
- **On an island, reach for them when a gap, chip or cell can be missed for a reason the tag does
  not name** — a typo in a word the item prints, a lexical slip, a second gap about something else.
  Where every gap *is* the confusion (`dem` for `den`), leave them off: that miss is the tag's.
- **Reach for them when a pin cannot see the error.** A pin is attributed when it is absent or
  displaced, never when the learner *adds* a word — so a `translate` probe whose tag names an added
  word must declare a `failed` predicate that catches it (validator-enforced; the tags and their
  sites are in [`focus-tags.md`](focus-tags.md#errors-that-add-a-word)).
- **A `failed` predicate never fires on a rendering the item accepts** (validator-enforced, through
  the same evaluator): it would charge the tag the moment a correct sentence carried any slip.
- **Case is folded unless the item says `case_sensitive: true`.** Opt in only where the capital is
  the graded decision; every predicate written without the flag keeps the meaning it had.
- **Adding or changing predicates is not a `revision` bump.** They change neither the prompt nor
  what counts as correct — the learner answered the same question — so a logged attempt keeps its
  revision, and `progress:audit` re-reads a probe attempt through today's predicates under the same
  revision gate as today's `key_tokens`. A change to prompt, answers or scoring made in the same
  edit still bumps.
- Without predicates nothing changes: silencing every unmatched miss corpus-wide was measured to
  invert the weakness signal (backlog P12-6), so they are additive, item by item.

---

## Choosing the activity boundary

An exercise file earns its own activity only when an editor can finish the sentence: **“The learner
opens this now in order to …”** with one concrete job. File history, generation batch and item count
are not acceptable answers.

| `activity` | Required contract | Use it when | Do not use it for |
| --- | --- | --- | --- |
| `core` | `role: practice`, `stage: geruest`, exactly one per topic, 8–15 items | the shortest scaffolded route through the topic's central outcomes | every item the topic owns |
| `extension` | `role: practice`, `stage: geruest` or `ausblenden` | one additional contrast or subskill that can be skipped without breaking the core | a late file created only because the primary was once frozen |
| `application` | `role: practice`, `stage: transfer`; at least one per topic must require production; written items only | the same points in new sentences: translation, cloze, a written message | listening, speaking or a document — those are tasks |
| `task` | `role: practice`, `stage: transfer`, a `skill` | one situation for one skill around one stimulus: a recording, a document, a message to write, a conversation to hold | a second application with a different name |
| `remediation` | `role: drill`, `stage: ausblenden` | one named confusion selected from evidence or a known high-risk contrast | a mandatory second lesson or general revision |

Every one also declares `title_de`. The topic page shows the activities as the same steps on every
topic ([ADR 0019](../adrs/0019-a-topics-exercises-are-three-steps.md)): **Üben** (`core` first, then
`extension`), **Anwenden** (`application`), **Aufgaben** (`task`, listed Hören, Lesen, Schreiben,
Sprechen), and **Gezielt wiederholen** (`remediation`, last and optional). Manifest order holds within a step. The page shows
one set at a time, and the step lists its sets by `title_de`
([ADR 0020](../adrs/0020-a-topics-exercises-are-one-path.md)), so a title must tell a set from its
siblings on its own.

**One kind of work per set** (validator-enforced, `packages/content/src/exercise-steps.ts`):

- An `application` set holds no `listen`, `audio-comprehension` or `speak` item and no document.
  The sets that still do are `MIXED_APPLICATION_PENDING`; the list only shrinks, and
  `tests/exercise-steps.test.ts` holds its length.
- A `task` set's items fit its `skill`. `hoeren`: a set recording, or listening items only — a
  recording set keeps its `form` and `reply` rungs. `lesen`: a document (the set's `stimulus`, or
  one on every item), and nothing asked by ear. `schreiben`: `write` items. `sprechen`: `speak`
  items.
- A `schreiben` or `sprechen` task set is one situation: one message to write or one conversation
  to hold, and its title names that situation. A second, unrelated prompt is a second task set, or
  stays in the application it came from (an application may hold `write`). The author decides
  this; no gate checks it.
- **A B2 unit has one written and one spoken task at the length of the Goethe-Zertifikat B2**: in
  `-schreiben` a forum post (`min_words: 150`) or a semi-formal message (`min_words: 100`), each
  with four points in `requirements`; in `-sprechen`, as a second item after the short situation, a
  talk in three parts (its model has 370–400 words, the length of four minutes) or a discussion whose partner's three arguments stand in the prompt. The two
  written forms alternate along the spine, and so do the two spoken ones. The title of the
  `-sprechen` set names both situations.
- The suffix names the task: `-hoeren`, `-diktat` and `-aufgabe` are `skill: hoeren`, `-dokument`
  is `skill: lesen`, `-schreiben` is `skill: schreiben` and `-sprechen` is `skill: sprechen`.

The graph derives the medium: all `listen`/
`audio-comprehension` becomes `listening`; a stimulus becomes `document`; everything else is
`mixed`. A medium never answers why the activity exists.

Review an existing topic in this order:

1. Run `bun run activity:audit`; open dense topics, core-band exceptions and missing productive
   applications.
2. Read item ids, outcomes, focus tags and response types together. Counts only locate the review.
3. Keep one coherent core. Move free production out of an overloaded scaffold and into an existing
   or new application.
4. Merge or retire an extension that has no independent learner job. Keep short listening and
   document activities when the artifact and question form a complete task.
5. Treat multiple remediation files as a targeted bank, not sequential lesson steps.
6. If an item moves, update manifest membership, probe `arming:` and `data/grading-decisions.yaml`
   in the same change. Run `bun run validate` and the audit again.

Do not “solve” a dense topic by adding all item counts. That hides overload. Do not solve it by
splitting every ten items either. The boundary is a pedagogical job with a beginning and an end.

---

## Item mix (validator-enforced, per topic)

Recognition items are cheap to author and cheap to answer, so a catalog drifts toward them on its own. The A1 pilot learner scored **93% on `mc`, 94% on `match` and 45/45 on `order`** against **54% on `translate`** — the constrained formats had stopped carrying information, while the one format that discriminates was 13% of the catalog. `bun run validate` therefore enforces, over the union of a topic's `role: practice` sets:

| Rule | Why |
| --- | --- |
| **≥ 2 `translate` items** | Free production of a whole sentence is the only format here that reliably separates learners who can build German from learners who can recognize it. |
| **`mc` ≤ ⅓ of the topic's practice items** | Recognition cannot carry a topic. |
| **`mc` + `match` + `order` ≤ 45%** | Above that, the learner mostly picks from what is already on screen and rarely has to produce anything. |

Checked per **topic**, not per set, so a set may still specialize — a Hören set is all `listen`, and should be.

**Both ratios count written items only — `audio-comprehension` is excluded from the numerator *and* the denominator.** Every argument above is about production: recognition is capped because the learner "never has to produce it", and a listening comprehension task cannot ask for production without conflating two skills. Counting it in the denominator alone — which is what the rule did at first — let each recorded item buy its topic more room for written recognition, measurably loosening both caps on most of the corpus the moment the recordings attached. The same exclusion applies to the stricter placement caps below. Pinned by `tests/item-mix.test.ts`, whose second test fails if no practice set owns audio — without that, the first test proves nothing.

`order` gives the learner every token and asks only for the sequence. It is scaffolded first-encounter practice for a word-order rule, not a test of one, and it saturates fast — 99% over 78 attempts here. **Validator-enforced at ≤ 2 per set**, and per *set* rather than per topic on purpose: the topic-level caps above cannot see a single set that is mostly `order`, because a sibling set's `translate` items dilute the ratio. `a2/trennbare-verben` had 4 of 18 while `trennbar-wortstellung` was one of the worst persistent weak focuses in the log — a quarter of the practice for a rule the learner was failing handed them the tokens. Never let `order` stand in for a `translate` of the same rule.

**Adding or moving items changes evidence identity.** `pathDone` reads the explicit
`primary_practice`; attempts and probe arming use the set/item pair. To move an item, keep its id
and revision and add `"<old-set>::<item-id>": <new-set>`, both by their current set ids, to
`ITEM_MOVES` in `src/lib/set-id-migration.ts`
([ADR 0019](../adrs/0019-a-topics-exercises-are-three-steps.md)). Every attempt reader applies
the map, so the learner's history follows the item. The validator holds the rest: the new set
holds the item, the old location never holds that id again, chains end, and probe `arming:` keys
and `data/grading-decisions.yaml` name the current location. The owner queue is read through the
map. A cast name the item's turns carry fails the continuity check until a record or
`continuity_pending` names the new set. Never move an item into the `primary_practice` set: its
item list must not grow. Preserve ids when the learning design is already sound, but do not create
a meaningless extra file merely to protect a test profile. During pre-release normalization, the better course outranks backward compatibility.

---

## Task sets

A task set is one exercise set built on one shared recording ([ADR
0016](../adrs/0016-lessons-are-tasks-and-a-cast-carries-them.md), decisions 1 and 2): the learner
hears one scene and does 4–6 things with it. Rules, all validator-enforced (`exerciseSetSchema`
for the file, `taskSetProblems` in `packages/content/src/task-sets.ts` for the rest):

- **The set names the recording.** `recording: <artifact-id>` at set level, resolving to
  `content/listening/<level>/<id>.yaml` of the set's own level; `max_replays` (default 3) is its
  play budget. A set has one stimulus, so `recording` and `stimulus` exclude each other. Its
  `audio-comprehension` items omit `source` and `recording`; every other set's items keep them.
- **The items climb one ladder.** Every item has a `rung`, and rungs never go back:
  `gist` → `detail` → `who` → `form` → `reply`. A rung may repeat. The first item is `gist` and
  the last is `reply`, and at least 4 items are scored (`write` and `speak` are not).

  | Rung | Item type | Options |
  | --- | --- | --- |
  | `gist`, `detail` | `audio-comprehension` | ≥ 4 |
  | `who` | `audio-comprehension` | ≥ 3, every one a name in the recording's `speakers` |
  | `form` | `cloze` or `translate` | — |
  | `reply` | `translate` or `write` | — |

- **The name says it.** `<topic>-aufgabe`, or `<topic>-aufgabe-<n>` for a second task, with
  `role: practice`, `activity: task`, `skill: hoeren`, `stage: transfer`. The suffix names
  recording sets only.
- **A converted topic asks no listening question outside a task set.** Once a manifest lists one
  task set in `elements.exercises`, no other non-probe set of that topic may hold an
  `audio-comprehension` item. Probe families are exempt.
- **Converting retires, it never renames.** Mark the old listening set `retired: true` and drop it
  from every manifest list. A retired set is listed by no manifest, armed by no probe and served
  nowhere — not on the page, in training, remediation, probes or the measurements — but its file
  stays, so its set and item ids stay reserved and logged attempts keep resolving. Write the task
  set's items as new ids in the new set.

**What the learner sees.** The set opens on its listening questions, as the exam does (*Lesen Sie
zuerst die Aufgaben.*): the `question` of every `audio-comprehension` item, numbered, without its
options, and one line counting the items on the scene's language that follow. The player is already
there, and reading the list costs no play; the learner plays when ready and moves to the first item.
From then on one player sits beside the items with one play budget for the whole set, and the
listening questions stay under it — the current one highlighted, answered ones marked — so the
learner always knows what to listen for next. The transcript, line replay and slower speed appear
only once every item is answered.

### The recording's script

The questions are read first, so a task tests **listening, not memory** — and a script written like
a reading text makes every question easy. Not validator-enforced; the author reads the script
against its items:

- **It is speech, not a written dialogue.** Short turns; hesitations and fillers (*äh*, *also*,
  *na ja*); discourse particles (*doch*, *mal*, *ja*, *eigentlich*); a self-correction; a reaction
  before an answer — all within the level's grammar and Wortliste.
- **Each listening question is answerable from one stretch of the recording, and its answer competes
  with a distractor in the scene**: a plan that changes (*um sechs … nee, doch lieber um sieben*), an
  option mentioned and rejected, a second person's different answer. The right option is never
  simply the only thing said.
- **No line recaps the facts the items ask for.** *Also: ich bringe …, und du kommst …* answers the
  detail question for the learner; people in a real conversation do not summarise for a listener.
- **Length serves the task**: as long as the distractors need, no longer.

---

## Placement sets (the entry test)

One `role: placement` set per level, at `content/exercises/<level>/placement-<level>.yaml`, anchored
to the level's **last** topic in the spine (as the checkpoint is) so every focus tag introduced
anywhere in the level clears the curriculum-order check. Seven rules, all validator-enforced, all
tighter than the practice equivalents — a practice item the learner guesses costs one wrong answer,
a placement item they guess **retires a whole lesson they will never be shown again**:

| Rule | Why |
| --- | --- |
| **Every topic of the level, ≥ 2 items** | One item is a coin flip, and the verdict is permanent. Sizing follows from this: A1 is 24 items over 10 topics, A2 is 52 over 25. |
| **Every item's outcomes belong to exactly one topic** | The item's score decides that topic's verdict; an item counted toward two would blur both, and eleven items could otherwise "cover" twenty-two topics. |
| Outcomes belong to topics **of the set's own level** | |
| **`mc` ≤ 25%**, `mc`+`match`+`order` ≤ 40% | Recognition is precisely what a placement test must not mistake for knowledge. |
| **≥ 1 listening item** | Nothing else stops a placement test being read end to end, and certifying reading while placing the learner out of the listening topics is the worst false positive this design can produce. Prefer `audio-comprehension`: it visibly becomes reading where audio is unavailable, while `listen` needs a German voice to be answerable at all. |
| **No `write`/`speak`** | Open production is never verified, so it cannot score — and since "every item answered" is half the pass condition, one unscorable item would make its topic permanently unplaceable. |
| **Every item has `explain`** | The results screen is the one place a learner who places out ever meets this material. |

`key_tokens` follow the ordinary rules, and an item that does not drill one nameable confusion stays
untagged **and therefore unpinned** — `key_tokens` without a `focus` grades nothing, and the
validator says so.

---

## Vocab entries

- Nouns need `gender` + `plural` (with article: "die Äpfel"); verbs need `partizip2`, `aux`, `praesens_3sg`, and `valence` when governed ("+ Dat").
- A strong or mixed verb needs `praeteritum` (er/sie, laid out like `praesens_3sg`: `fuhr ab`, `zog sich an`); the schema decides which verbs (`needsPraeteritum`: a Partizip II in `-en`, or the closed mixed/modal list). The Formen card grades these forms typed, so a form with a **second standard variant for the same meaning** — `die Pizzas`/`die Pizzen`, `sendete`/`sandte`, `ist`/`hat geschwommen` — names it in `forms_accept` (`plural`, `praesens_3sg`, `praeteritum`, `partizip2`, `aux`), or the card rejects correct German. Leave out rare, dated, colloquial and other-meaning forms (`Worte` for `Wort` = word, `Praktiken` for `Praktikum`), and a form the entry's own note rules out. Alternates show only on the Formen card's answer side, as also correct.
- **A gloss is a concise idiomatic translation — the retrieval cue, never a definition.** Target
  1–4 words per language; *Herz* is "heart · сердце", not "the organ in the chest that pumps and
  beats faster when you run". A definitional gloss breaks both card directions at once: as the
  production prompt it makes the learner solve a riddle before retrieving the German, and as the
  recognition answer it withholds the one word the card exists to anchor. No schema check sees a
  definitional gloss; `bun scripts/gloss-shape.ts` measures it. A short **disambiguating
  parenthetical** is allowed
  only where two shipped cards would otherwise share a production prompt (the P22-11
  `Angebot`/`Sonderangebot` hazard — `bun scripts/gloss-shape.ts` reports same-deck collisions in EN, and `--rivals` the prompts
  shared in EN, RU or UK across all decks),
  and it still must not contain the German answer. Everything the definition was trying to teach
  — usage, register, L1 contrast, idioms — lives in `note`, on the answer side. Measured by
  `bun scripts/gloss-shape.ts`; `tests/gloss-shape.test.ts` pins each deck's count of ≥8-word
  glosses and the numbers may only go down, one repair wave at a time.
- **`en_compact` is the English half of a dual-language card, not a replacement for `en`.** Keep `en` complete and determinate for EN-only mode. If both English and RU/UK need a parenthetical or dash clarification, put the full distinction in each standalone gloss and add a shorter, plain English translation in `en_compact`; the RU/UK dual view then explains the distinction once. Extended usage teaching belongs in `note` on the answer side, and the note must add to rather than paraphrase the gloss.
- **`ipa` (Lautschrift)** on every entry except sentence-length `phrase`s: Duden-flavoured IPA of the **headword alone**, generated with `bun run gen:ipa` and then **reviewed** — the generator is weakest on compounds, separable verbs and loanwords. The character set and the transcription rules (stress, uvular r, syllabic consonants, glottal stop, the U+0261 copy-paste trap) are enforced by `bun run validate` and written out in [`docs/authoring/lautschrift.md`](lautschrift.md) — read it before hand-editing an `ipa`.
- **`accept` on a vocab entry** — other correct typed answers for the EN/RU→DE production card. It exists because `de` is *three* things at once: the Wortliste key (matched against the manifest character for character), the answer shown on the back, and the answer the learner must type. For most words those coincide; for four classes they do not, and without `accept` the card marks correct German **wrong**:
  - a **reflexive verb** — the headword is `ärgern`, but the form to produce is `sich ärgern`. `accept` covers the typed side; the shown side is **derived, never authored**: wherever reflexivity is declared (below) and `de` lacks `sich`, every learner-facing surface — both card faces, the TTS, the Wortschatz tables, `/referenz/verbformen`, Wortfeld and Wortnetz members — prints `sich ärgern` (`shownHeadword`, `packages/schema/src/headword.ts`). Card identity, Wortliste coverage and grading keep the bare key;
  - an **adjectival noun** — the card shows `die Deutsche`, but `der Deutsche` and `ein Deutscher` are equally right (same for `Angestellte`, `Verwandte`, `Erwachsene`, …);
  - a **spelling variant** the course itself teaches (`die Disko` beside `die Disco`, `Geographie` beside `Geografie`) — a card that rejects it is teaching against its own article;
  - a **reflexive verb's form fields** must also carry `sich` (`bewirbt sich` · `hat sich beworben`), because `deDetail` and the `/referenz/verbformen` table both **compose** `hat ${partizip2}` out of them — bare forms there do not merely drop a pronoun, they teach `hat gefreut`, and they collapse the minimal pairs the decks are built on (`treffen`/`sich treffen`, `anziehen`/`sich anziehen` would print the same Perfekt). `bun run validate` enforces this whenever reflexivity is **declared** — the headword starts with `sich `, or `valence` leads with it. A verb whose valence offers *both* readings (`+ Akk / sich`, as for `anziehen` = to put a garment on) is genuinely dual: its forms stay bare and the rule does not fire. So say which one you mean in `valence` — that field is what the check reads.
  An **article-free proper noun** is not solved with `accept`: it is `pos: phrase`, so the noun path never prepends an article. `das Deutschland` is not German. `die Schweiz` stays a noun — it really does take the article, and that card *is* the lesson.
- **Card identity**: flashcard history is keyed by `<vocab-file-id>::<de>::<direction>`. Renaming a headword or the vocab file id resets the learner's SRS history for it — avoid unless the entry was wrong.

## Muster entries

A Muster deck (`content/muster/<id>.yaml`, file name = `id`) holds one `kind` of authored pattern —
`rektion`, `kollokation`, `redemittel`, `umformung`, `deklination` or `praeposition` — and each entry becomes **one production card** in the
pattern family ([ADR 0029](../adrs/0029-pattern-cards-are-a-second-card-family.md)): the learner
reads a sentence frame and its meaning and types the gap. The card never shows the citation form
`de` or the entry's gloss before the answer; they come after it, with the `note`. Muster entries
are not vocabulary: no Wortliste coverage, vocab page, IPA or word count reads them.

The validator holds the shape — exactly one `___` per frame, 2–3 frames, unique entry `id`s,
non-empty `answer`/`accept` with no filling listed twice (after the grader's normalisation),
every filling typeable from the insert bar, `handlung` only on `kind: redemittel` and resolving to
a key of `data/handlungslisten/goethe-dtz.yaml` (bare, or as `goethe-dtz-handlungen:<key>`), a
`from` on every `umformung` and `deklination` frame and on no other, a `focus` list of registered tags
at or below the entry's level on every `umformung`, `deklination` and `praeposition` entry and on no
other, the shape of the filling those three kinds ask for (below), and
language discipline as on every content file. What it cannot see is whether a frame is
determinate, so these are the author's:

- **The frame, not a bare L1 cue, selects the answer.** Read the frame with its meaning line and
  ask what else a learner could correctly type into the gap.
- **Every standard filling that fits the frame is in `accept`** — `am` beside `an dem`, `fällen`
  beside `treffen`, `Hättest du Lust` beside `Hast du Lust`. A correct filling the card rejects
  teaches the learner that correct German is wrong.
- **A frame whose gap admits a rival pattern is rewritten until it does not.** `Ich freue mich ___
  den Urlaub` admits `über` as well as `auf`; `Ich freue mich schon ___ Wochenende` does not.
- **Rektion gaps the preposition and its article together, and the frame's noun makes the case
  visible**: the noun after the gap fixes gender and number, so the determiner's ending is the
  case (`Ich warte ___ Bus`: `auf den`, and `auf dem` is the wrong case). A gap with no noun after it asks the preposition
  alone. The determiner itself is not graded: a Rektion gap also accepts every determiner of the
  same ending class in place of the authored one (`auf den` → `auf einen`, `auf deinen`, `auf
  diesen` …), and a fused preposition its unfused forms (`vom` → `von dem`, `von einem` …). So
  **do not list determiner variants in `accept`**; list only what the rule cannot derive, such as
  the fused form of an authored unfused filling (`an dem` → `am`) where the frame allows it. A
  pronoun answer (`auf mich`) gets no variants.
- **Kollokation gaps the collocating verb (or the fixed noun)**, never a word guessable from
  grammar alone: `eine Entscheidung ___` asks for `treffen`, not for an ending.
- **Redemittel gaps a 2–4-word fixed chunk** (`Meiner Meinung nach`, `Hast du Lust`). A gap that
  opens a sentence does not grade the first letter's case — the frame dictates it — so author the
  answer as it stands in the sentence.
- **Umformung shows source German in `from` and gaps the clause the connector governs**
  ([ADR 0033](../adrs/0033-a-sentence-transformation-is-a-muster-kind.md)). The frame's `de` opens
  the rewritten sentence up to the connector, and the gap is the rest of that clause, two words or
  more: `from: "Ich bleibe zu Hause. Ich bin krank."`, `de: "Ich bleibe zu Hause, weil ___."`,
  `answer: "ich krank bin"`. A relative clause has no connector before its pronoun, so there the
  gap takes the pronoun too (`Das ist der Mann, ___.` → `der neben uns wohnt`). Its own rules:
  - **The frame fixes what the connector does not decide**: which clause comes first, the subject
    and the tense. Write `from` so that the subject of the gapped clause already stands in it as
    the learner will type it — a pronoun stays a pronoun — or a second correct answer repeats the
    noun.
  - **Every standard order of the clause is in `accept`**, because word order is what the gap
    grades and no order is forgiven: a pronoun object before a noun subject (`damit mich die Kinder
    verstehen`), a second position for an adverbial, a Präteritum beside the Perfekt (`als ich nach
    Hause kam`), a correlate (`dann` after a fronted *wenn*-clause). A clause with two free
    adverbials has too many orders: cut one from `from` instead of listing them.
  - **The filling adds no vocabulary.** Every content word of `answer` and of each `accept` has a
    counterpart in `from`, in the same or another inflected form; only function words (articles,
    pronouns, auxiliaries, modal verbs, prepositions, *zu*, *nicht*, connectors) come and go. The
    validator checks this by token overlap (`packages/content/src/umformung-overlap.ts`): it
    carries a strong verb across its stem change through the vocabulary's verb forms, and it
    cannot see a word used in another sense.
  - **An entry is one target structure, and its `focus` names the registered tags that structure
    practises**, each introduced at or below the entry's level. The tags order fresh cards by the
    learner's weak focuses and do nothing else: a card grade is never an attempt.
  - **The citation form names the structure and its verb position** (`…, weil + Nebensatz (Verb am
    Ende)`), and the frame's translation is the meaning of the rewritten sentence.
- **Deklination shows a phrase in the nominative in `from` and gaps the whole phrase in the case the
  sentence needs** ([ADR 0034](../adrs/0034-endings-and-prepositions-are-muster-kinds.md)):
  `from: "ein guter Freund"`, `de: "Ich fahre mit ___ in den Urlaub."`, `answer: "einem guten
  Freund"`. Its own rules:
  - **The gap is the article, the adjective and the noun together**, word for word the phrase of
    `from`: no word added or left out, the same article word (*ein* never becomes *der*) and the same
    number. A participle or a comparative stands in `from` already formed (*das gestohlene Fahrrad*).
  - **An entry is one row**: article word (*der*, *ein*, none), case, and gender or plural where the
    ending differs. Its citation form names the row with an example, the case written out:
    `ein + Adjektiv, Dativ maskulin: einem guten Freund`.
  - **The filling differs from `from`.** Only an entry whose citation form names the *Nominativ*, or an
    *Akkusativ* that looks like it (feminine, neuter, plural), may leave the phrase unchanged, and
    then at least one of its frames differs in form from the entry the learner confuses it with
    (*das neue Auto* beside *ein neues Auto*). The validator reads the case from the citation form; it
    does not check the comparison.
  - The validator compares the words by their endings. It cannot see that the case is the wrong one
    for the sentence, nor a plural that looks like a declined singular (*die Frau* → *den Frauen*).
- **Präposition gaps the preposition and, where there is one, the article** *der* or *ein* (`an den`,
  `im`, `nach`, `seit einem`), and no other word: a possessive or *dieser* stays in the frame
  (`___ meinem Zimmer` → `in`). It has no `from`. Its own rules:
  - **The sentence and its translation decide the meaning.** Every other preposition a native speaker
    would use there is in `accept`, with its article. A frame that admits more than three prepositions
    is rewritten; *am* and *an dem* count as one.
  - **An entry is one use**: *an* with a direction, *um* with a clock time, *bis zu* with a point in
    time. The fixed preposition of a verb, an adjective or a noun is a Rektion entry.
  - **The article is graded.** Unlike a Rektion gap, this one derives nothing: list the contraction
    and the full form where both are normal, and make the translation decide between *der* and *ein*,
    or accept both.
- **The `focus` of a Deklination or Präposition entry** follows the Umformung rule: the registered tags
  the entry practises, each introduced at or below its level.
- **The frames of one entry differ in person, tense or clause type**, so the pattern is retrieved,
  not the sentence remembered. A review moves to the next frame; a retry after a miss repeats the
  frame it was missed on.
- **Vocabulary at or below the entry's `level`**, in the frames and the meaning lines alike.
- **Card identity is `<deck id>::<entry id>::muster`.** Reword a frame or the citation form freely;
  renaming an entry `id` or the deck `id` resets the learner's history for it.

The gaps of every kind but Rektion are graded exactly against `answer` and `accept`, with the
production card's normalisation (punctuation and spacing are not graded, case is, and an `ae`/`oe`/
`ue`/`ss` substitute is a near miss).
