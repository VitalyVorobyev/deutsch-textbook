# ADR 0029: Pattern cards are a second card family, scheduled beside vocabulary and counted apart

Status: accepted · 2026-12-15 · its fixed small daily ration superseded by [0032](0032-the-learner-chooses-each-card-familys-daily-budget.md) · 2026-12-19 · its list of kinds and its levels amended by [0034](0034-endings-and-prepositions-are-muster-kinds.md) · 2026-12-22

## Context

Every vocabulary entry stores its forms — a noun's plural, a verb's Präsens, Partizip II and
auxiliary — but a flashcard grades only the headword with its article. The forms were display
text on the back of a card. The learner's evidence says this is where production fails: the
weak tags that persist are the Präteritum of strong verbs and the Partizip II, and typed
translation scores far below cloze and multiple choice. Knowing a word and producing its forms
under time are different skills, and only the first was scheduled.

The course already has one scheduler, FSRS, with one queue rule, a daily ration of new cards and a
retry rule for misses. A second scheduler, or a second store, would split the review debt the
learner sees and the one rule every surface plans from.

## Decision

**A pattern card is a card: FSRS-scheduled, stored in the same card states, under the same id
scheme** (`<deck>::<headword>::<direction>`, a new direction per kind). The first kind is the
Formen card, generated from a vocabulary entry: a noun's plural with its article, or a strong or
mixed verb's er/sie forms of Präsens, Präteritum and Perfekt, typed and graded part by part,
passing only when every part is right. A verb whose Präteritum the weak rule cannot derive must
author it; a regular weak verb gets no card, because nothing in its forms is word-specific.

**Pattern cards are their own family.** The one queue rule plans one family at a time: a
vocabulary queue never deals a pattern card, and pattern cards have their own small daily ration
that never spends the vocabulary one. A pattern card layered on a word turns fresh only once the
word's production card has been graded: forms are trained on words the learner already produces.
A miss is retried later in the session by the same rule as any card.

**Pattern cards are card evidence only.** This adds a row to [ADR 0003](0003-the-evidence-model.md)'s
table without changing any other:

| Signal | Class | What it may do |
| --- | --- | --- |
| Pattern card grade | card evidence, its own family | its own FSRS schedule and lapse counts; never an attempt, so never accuracy, mastery tiers, probes or `weakFocuses`; never counted as a vocabulary card, a learned word or a due word |

## Consequences

- No new scheduler, store key or snapshot version: a pattern card's state is one more record in
  the card states, merged and migrated as any card is.
- Every consumer that reads cards or card states must say which family it means. Vocabulary
  summaries (word mastery, due badges, deck completion, a topic's reviewed cards, "cards
  started") read the vocabulary family; the audit reports pattern cards as their own direction.
- Practising forms does not move the measured `praeteritum-vollverben` or `partizip2-form` tags
  directly. Whether it helps is read where it should be: in the probe retention of those tags.
- An entry with a debatable form (a verb strong in one sense and weak in another) needs one
  authored choice, made from its gloss and its own Partizip II.
- Authored pattern decks (government, collocations, Redemittel) are the next kinds; they join the
  pattern family under this decision.
