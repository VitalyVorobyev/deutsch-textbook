# Proposal: from knowing a rule to using it in a second

Status: open · 2026-12-21. The owner brought an outside suggestion list: twelve daily trainers, five
directions and a fifteen-minute *Daily Language Workout*. This is that list held against what the
course already does. Three parts are decided elsewhere and are not open here: pattern cards as a
second card family ([ADR 0029](../adrs/0029-pattern-cards-are-a-second-card-family.md)), their
order ([ADR 0030](../adrs/0030-new-pattern-cards-follow-weak-focuses.md)) and their daily amount
([ADR 0032](../adrs/0032-the-learner-chooses-each-card-familys-daily-budget.md)).

## The question

The learner knows that *mit* takes the dative and still says *mit meinen Sohn*. Which of the
suggested trainers add retrieval practice the course does not already schedule, and which would
only rename what exists?

## What the list asks for, and where it stands

Counts are `bun run muster:coverage`.

| Suggested | Stands | Where |
| --- | --- | --- |
| Verb forms | shipped | Formen cards: verbs, Präsens, Präteritum and Perfekt typed part by part |
| Article and plural | shipped | word cards grade the article; Formen cards for nouns |
| Rektion | shipped to B1 | Muster entries; every A1–B1 word whose vocabulary entry records a preposition has one, and most B2 words do not yet |
| Redemittel | shipped | Muster entries, one or more for each of the 41 DTZ Handlungen |
| Kollokationen | shipped | 113 entries; no outside list exists to divide by, so growth is authoring judgement |
| Prepositions, declension, word order | shipped as exercises; cards decided | items carry the confusion's focus tag, and mixed training serves the weak tags first (`src/lib/weakness.ts`); endings and prepositions are Muster kinds ([ADR 0034](../adrs/0034-endings-and-prepositions-are-muster-kinds.md)), and word order is trained by Umformung |
| Sentence transformation | shipped | Umformung cards: 27 entries, the clause after the connector typed ([ADR 0033](../adrs/0033-a-sentence-transformation-is-a-muster-kind.md)) |
| Similar words | partly | a pair is drilled only where it is a registered confusion (`wo-wohin` is; *kennen / wissen* is not: `docs/authoring/focus-tags.md`); there is no card for a pair |
| Word formation | partly | taught where a unit owns it; not drilled apart |
| Spelling | shipped | every produced card and item is typed and graded on spelling |
| Listening for numbers, times, addresses | shipped as exercises | listening tasks and the exam sets; word cards are deliberately never dictated |
| Personal error trainer | partly | see below |
| One timed daily workout | shipped in another shape | the daily session and the two *Heute* tiles, each with a learner-chosen amount instead of minutes |
| Production over selection | the rule already | pattern cards are typed; the learning-design rule is active recall with typed input |

## Constraints any answer must respect

- **One scheduler, one queue rule, two families.** A new trainer is a card kind in the pattern
  family or an exercise item with a focus tag. It is never a third store or a second scheduler.
- **Pattern grades are card evidence only.** They never write an attempt, so they never move
  accuracy, mastery or `weakFocuses`.
- **No streaks, timers or points.** The amount is the learner's own number per family.
- **A pattern deck has a denominator or says that it has none.** Rektion divides by the
  vocabulary, Redemittel by the DTZ list; Kollokation publishes counts.

## Open decisions

- **A personal error trainer.** The suggestion is to turn the learner's logged mistakes into new
  items in another context. Three mechanisms already cover part of it: a failed `translate` comes
  back once in the same run in a lighter form; mixed training serves the weak focus tags first;
  and new pattern cards follow those tags. What none of them does is carry a *specific* wrong
  form (*im Freizeit*, *ich habe umgezogen*) into a new sentence. Before designing one, measure on
  the owner's snapshot how many repeated wrong renderings fall outside every weak tag and every
  Muster entry (`bun run progress:audit --profile vitaly --pull`, then re-grade the logged
  attempts as the roadmap's production stream does). If nearly all are inside, the answer is more
  entries, not a new mechanism. Items written by a model at run time are out: the course is
  authored and reviewed, and a generated sentence cannot be.
- **Cards for confusable pairs** (*kennen / wissen*, *dort / dorthin*). They fit the Muster frame
  unchanged: one gap, one member of the pair as the only filling.
  [ADR 0034](../adrs/0034-endings-and-prepositions-are-muster-kinds.md) adds no kind for them,
  because the learner already makes the choice correctly in multiple choice. Open is whether any
  pair is weak in production: the first step is a list of the pairs the logged wrong answers
  actually show.
- **Statistics per skill.** *Fortschritt* counts vocabulary cards and leaves pattern cards out
  (`src/pages/progress.astro`); only `progress:audit` reports them. Whether a line per pattern kind
  helps the learner decide anything is unproven.
- **Word formation as cards.** Deferred until a unit's evidence shows derived forms failing. For
  separable prefixes the evidence is the production probe of the B1 topic `vorsilben-bedeutung`
  (`probe-vorsilben-bedeutung`), asked 2, 7 and 21 days after the topic work. If two of the three
  answers fail, the next step is an ADR for a Muster kind that asks for the prefix; if they hold,
  the topic and the Wortnetz notes on the cards are enough.
