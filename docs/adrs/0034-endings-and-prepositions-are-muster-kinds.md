# ADR 0034: Endings and prepositions are Muster kinds; the levels open to B2

Status: accepted · 2026-12-22 · amends [0029](0029-pattern-cards-are-a-second-card-family.md)
(the list of kinds and the level limit)

## Context

The learner recognises the right form far more often than they produce it, and what they forget
first is form: the ending of an adjective or participle, and the preposition with its article for
a place, a direction or a time (`bun run progress:audit --profile <slug>`, the *weak focuses* and
`translate` lines). The course teaches both in their topics and tests them in exercises. Nothing
schedules them: a deck card asks for a word, and none of the four Muster kinds asks for a form.

Two further kinds were on the list. Word order after a connector is already trained by `umformung`
([ADR 0033](0033-a-sentence-transformation-is-a-muster-kind.md)), and a passive with a modal is a
transformation too. Pairs like *kennen* and *wissen* are a choice between two words, which the
learner already makes correctly in multiple choice; a card would train what is not weak.

## Decision

**Two kinds are added, `deklination` and `praeposition`. No kind `satzbau` or `kontrast` is.**

`deklination` drills an ending in the phrase it belongs to. The frame's `from` shows the phrase in
the nominative, and the gap is the whole phrase in the case the sentence needs.

```yaml
- from: "ein guter Freund"
  de: "Ich fahre mit ___ in den Urlaub."
  answer: "einem guten Freund"
```

- `from` is required on every frame. For a participle or a comparative it gives the phrase in
  the nominative as well (*das gestohlene Fahrrad*, *ein besserer Platz*); the card trains the
  ending, not the formation.
- **The gap is the whole phrase**, article included, because the article and the adjective ending
  decide each other. A gap in the middle of a word would show the learner where the ending is.
- **The learner adds no vocabulary**: every word of the filling is a word of `from` in the same or
  another form. The number never changes, and nor does the article word.
- **An entry is one row of the pattern**: article word (*der*, *ein*, none), case, and gender or
  plural where the ending differs. Its citation form names the row with an example.
- Where `from` and `answer` are identical, the frame is refused, except in an entry whose row is
  the nominative or an accusative that looks like it: there at least one frame of the entry must
  differ in form from a sibling entry the learner confuses with it.

`praeposition` drills the preposition together with what follows from it.

```yaml
- de: "Häng die Jacke bitte ___ Haken."
  answer: "an den"
```

- **The gap is the preposition and, where there is one, the article** (*an den*, *im*, *nach*,
  *seit einem*). It holds no other word.
- It has no `from`. The sentence and its translation must decide the meaning, and every other
  preposition that a native speaker would use in that sentence is in `accept`. A frame that
  admits more than three is too open and is rewritten.
- **An entry is one use**: *an* with a direction, *um* with a clock time, *bis zu* with a point in
  time. A fixed preposition of a verb, an adjective or a noun belongs to `rektion`, not here.

For both:

- Grading is `checkMuster`, unchanged, with no tolerance for an ending. A contraction and its full
  form (*im* / *in dem*) are both listed where both are normal.
- An entry names in `focus` the registered tags it practises, as `umformung` does, and those tags
  are its pull under [ADR 0030](0030-new-pattern-cards-follow-weak-focuses.md). Each kind gets the
  same floor as the others.
- Evidence is unchanged: card evidence in the pattern family, and nothing else.

**`MUSTER_LEVELS` becomes A1 to B2.** B2 is an authored level now, so its valence entries,
fixed phrases and transformations have a place. An entry's level keeps deciding when the learner
meets it.

## Consequences

- No new grader, card family, store key or snapshot version: two entries in each table that
  enumerates kinds, `from` allowed in a second kind, the validator's rules above, two deck files.
- The daily budget does not grow ([ADR 0032](0032-the-learner-chooses-each-card-familys-daily-budget.md)).
  With more kinds under one budget each kind comes up less often; the order by weak focus decides
  which matters most.
- The validator can check the stem overlap, the single article word and the shape of a preposition
  gap. It cannot see that a second preposition would be natural; the review of each frame stays
  with a reader.
- Whether the cards work is read from the weak-focus and `translate` figures of a later snapshot.
  Until then no further kind is added.
