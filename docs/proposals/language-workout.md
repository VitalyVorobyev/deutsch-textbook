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
| Verb forms | shipped | Formen cards: 193 verbs, Präsens, Präteritum and Perfekt typed part by part |
| Article and plural | shipped | word cards grade the article; Formen cards for 955 nouns |
| Rektion | shipped to B1 | 129 Muster entries; every A1–B1 word that governs a preposition has one (113 of 135 with B2, which waits for the Muster levels to open) |
| Redemittel | shipped | 55 entries, one or more for each of the 41 DTZ Handlungen |
| Kollokationen | thin | 43 entries; no outside list exists to divide by, so growth is authoring judgement |
| Prepositions, declension, word order | shipped as exercises | items carry the confusion's focus tag, and mixed training serves the weak tags first (`src/lib/weakness.ts`) |
| Sentence transformation | missing | no card or item asks for the same meaning with another connector |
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

## Decided from this list

- **Sentence transformation** becomes a Muster kind whose gap is a clause; its ADR is written with
  the change that adds it.
- **Kollokationen** grow at A2 and B1 from nouns the vocabulary already holds.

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
  unchanged: one gap, one member of the pair as the only filling. Open is which pairs: a pair
  that is a registered focus tag already has items and a weakness signal, a pair that is not has
  neither, so the first step is a list of the pairs the logged wrong answers actually show.
- **Statistics per skill.** *Fortschritt* counts vocabulary cards and leaves pattern cards out
  (`src/pages/progress.astro`); only `progress:audit` reports them. Whether a line per pattern kind
  helps the learner decide anything is unproven.
- **Word formation as cards.** Deferred until a unit's evidence shows derived forms failing.
