---
name: ship-topic
description: Author and ship a new Deutsch-Atlas topic or unit end to end — manifest, article, activities, pretest, probes, reading, vocab, atlas slot — through the agent team, with the independent review that catches what the gates cannot. Use when the user asks for a new topic, a new unit, a B1/B2 unit from the curriculum contract, or "the next unit".
---

# Ship a topic

The contract is the nine-line checklist under *Shipping a topic* in `content/CLAUDE.md`. Each
line's reasoning is in `docs/authoring/authoring-checklists.md`, and what the unit owns and may not
touch is in `docs/curriculum/`. This skill is the **procedure** that has shipped every B1 unit. For a B2 unit, the scope is in `docs/curriculum/b1-b2.md`; its structures are held against three syllabi (`bun scripts/structures.ts B2`, counts only), and a unit's rows cite the entries its **Grammar** and **Also claims** lines name.

## 0. Before drafting

- Read the unit's section of the curriculum contract and the previous unit's files. They are the
  structural model.
- Choose focus tags from `bun scripts/grammar-depth.ts <level> --thin` before inventing new ones;
  a new tag joins `docs/authoring/focus-tags.md` and `focusIntroducedBy` together.
- Vet any pasted or generated outline against `data/grammar-inventory.yaml`, the Wortliste and a
  reference grammar. Its gaps are the first thing to look for.
- From B1.4 on, open or update the record in `data/authorship-provenance.yaml` (the
  `authorship-provenance` skill) and fill `aiAssistance.tools` in the same commit as the draft.

## 1. The team writes it

The stages, the worktree rule and the checks per role are in [`docs/team.md`](../../../docs/team.md).
For a unit:

1. **One `course-author` writes the whole unit** except the audio, in this order: article, reading
   and vocab deck; recording scripts; then the core Grundübung (8–15 items), the application set,
   any extension or remediation set, the pretest, the probe families, the atlas slot and the focus
   tags. The items come after the article, so that none repeats a sentence from it. It ends with
   `bun run counts`; a new deck with recognition-only entries also changes the card number in
   `tests/contracts.test.ts`, by hand and on purpose. Brief it to **report** any German claim in its sources it finds false or too
   absolute, and not to fix it silently.
2. **`course-reviewer` reads all of it**, scripts first. The author applies the findings, and the
   reviewer reads the fixes.
3. **`audio-producer` renders the cleared scripts**, one unit per agent.

Units may be written in parallel. A unit that uses another one's focus tags or outcomes names that
branch as its base.

## 2. What the review looks for: all five fields of every item

The reviewer reads instruction, answer, `accept`, `explain` and `focus` together for every item; the
lead does the same for a sample from every set. The gates pass when these five disagree. The defect
classes that recur:

1. RU/UK case slips in explanation prose.
2. References to Russian inside an `en` field. The validator catches Cyrillic, not mentions.
3. Cross-language conventions in translate items: never grade an ordinal such as a floor number
   that RU counts differently.
4. Accept-list combinatorics. Close the item's *declared* variation (tense × lexical variants) and
   verify each cell through `gradeTranslation`. If the verb carries no part of the focus, name it
   in the instruction instead.
5. Prompt/answer faithfulness: a prompt word (*очень*) that invites an unaccepted German word
   (*sehr*).
6. RU/UK halves that calque the EN half's rhetoric. Run the `textbook-text-reviewer` →
   `textbook-text-editor` loop on fresh RU/UK halves *before* this review.
7. An item whose answer stands in the unit's own article (`bun scripts/giveaway-audit.ts`).
8. A rule stated too absolutely, and an accepted list that refuses correct German or admits wrong
   German.

Also check every taught heuristic against counterexamples a learner at this level will meet
(*teilnehmen an* against "almost always accusative"). A probe family is one retention curve: its
variants share one form and register. And the practice items that drill a family's forms share
the family's outcome.

## 3. Gates and ship

```sh
bun run validate && bun run activity:audit && bun scripts/grammar-coverage.ts <level> \
  && bun scripts/coverage.ts <level> && bun test tests/
```

Then run `bun scripts/prose-shape.ts content/topics/<level>`, fill and **review** `ipa` with
`bun run gen:ipa --only <deck>`, and scan produced answers for off-Wortliste German. Parse every deck
with the yaml package; never grep. Ship through the `pr-cycle` skill, which hands every new file
over with `bun run review:claude`. The topic is a draft until the owner has marked all its files in
Redaktion.
