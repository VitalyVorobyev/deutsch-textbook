# ADR 0032: The learner chooses each card family's daily budget, and the session's card steps follow it

Status: accepted · 2026-12-19

## Context

[ADR 0029](0029-pattern-cards-are-a-second-card-family.md) gave pattern cards (Formen and Muster)
"their own small daily ration": a fixed five new cards a day, with no setting, beside a word
budget the learner could already choose. Five was a guess made before anyone had reviewed a
pattern card. On the owner's snapshot of 2026-12-19, about six Formen cards became eligible a day
(production cards graded a day in December × Formen cards per production card, counted from the
cards' `introducedAt` and the built decks), so at five a day the backlog of eligible Formen cards
could only grow. Muster cards draw on the same five.

The owner asked for Formen & Muster to stand beside the word cards on Heute as a similar
activity, with a volume he can adjust over a wide range. A fixed ration cannot be that.

The daily session had the matching limit: its word step held 15 cards whatever budget was chosen,
and its pattern step 10, so a raised budget was spent only on the Karten runs.

## Decision

**Each card family's daily budget of new cards is the learner's choice, per profile.** Words and
pattern cards each have their own list of choices and their own default, stored and read the
same way; the default pattern budget stays five, so a learner who never opens the setting is
rationed as before. The budgets stay separate: one family never spends the other's, as ADR 0029
decided. Every surface that plans a family passes that family's choice, and what one surface
introduced today is spent for every other.

**A card step of the daily session holds its usual length, or the day's budget for its family
when that is larger.** One rule for both steps: a learner who raises a budget gets a longer
session, not new cards the session can never deal. At the default budgets the session is the
length it was.

This supersedes ADR 0029's "small daily ration" and nothing else of it.

## Consequences

- Heute shows the two families as sibling tiles, each counting the run it starts by the plan that
  run makes.
- A larger budget is a proportionally larger review load in the weeks and months after it; the
  setting says so in one line instead of capping the choice.
- At the highest budgets the session runs well past the 15 minutes Heute names. The length is the
  learner's choice, not a promise the session keeps.
- The choices stay on the device, as the word budget always did: no snapshot change. A learner on
  two devices sets each.
- No measurement chose the lists or the step lengths; they are heuristics, to be revised from use.
- Operational detail: [`../architecture/runtime-contracts.md`](../architecture/runtime-contracts.md).
