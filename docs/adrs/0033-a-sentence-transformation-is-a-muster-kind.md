# ADR 0033: A sentence transformation is a Muster kind whose gap is a clause

Status: accepted · 2026-12-21

## Context

The learner knows what *weil*, *deshalb* and *obwohl* mean and still builds the clause wrongly
under time: *weil wir haben mehr Zeit*. Typed translation is the weakest exercise channel, and
word order after a connector is a large part of why. The course teaches each connector in its
topic and lists them in Referenz, but nothing schedules the one move that speech needs: take a
meaning already in German and say it again with another connector, with the verb where that
connector puts it.

Pattern cards ([ADR 0029](0029-pattern-cards-are-a-second-card-family.md)) already give a typed,
FSRS-scheduled card for an authored pattern: a Muster entry with two or three sentence frames, one
gap each, graded against `answer` and `accept`. A free-form "rewrite this sentence" card would
need a grader for whole sentences and an accept list that grows with every optional word. The
part of the rewritten sentence that carries the skill is narrower than the sentence: it is the
clause the connector governs.

## Decision

**A sentence transformation is a fourth Muster kind, `umformung`. Its frame shows the source
German, opens the rewritten sentence up to the connector, and the gap is the rest of the clause.**
Where the opening word of the clause is itself the skill — a relative pronoun, whose case the
clause decides — or the clause has no connector (a bare *zu* infinitive), the gap is the whole
clause.

```yaml
- from: "Ich bin krank. Ich bleibe zu Hause."
  de: "Ich bleibe zu Hause, weil ___."
  answer: "ich krank bin"
```

- **One new frame field, `from`**: the source sentence or sentences, in German. It is required on
  every frame of an `umformung` deck and refused in every other kind. It is the card's cue and is
  shown above the frame; the frame's translation stays, as the meaning of the rewritten sentence.
- **The gap is at least two words**, and the frame fixes everything the connector does not
  decide: which clause comes first, the subject, the tense. What is left open is authored: every
  standard ordering the frame admits is in `accept`.
- **The learner adds no vocabulary.** Every content word of the filling occurs in `from`, in the
  same or another inflected form; only function words and word order change. A frame that needs a
  new word is a translation item, not a transformation.
- **An entry is one target structure** (*weil* from two main clauses, *deshalb* from a *weil*
  clause, *um … zu* from *damit*), with frames in different lexical settings. Its citation form
  names the structure and its verb position. The card id scheme, the rotation of frames and the
  retry rule are those of every Muster card.
- **Grading is `checkMuster`, unchanged**: `answer` and `accept` after the shared normalisation,
  with no twins and no tolerance for word order. A grader that forgave order would forgive the
  thing the card trains.
- **Pacing**: `umformung` is a sixth pattern kind under [ADR 0030](0030-new-pattern-cards-follow-weak-focuses.md),
  with the same floor, and spends the pattern family's daily budget
  ([ADR 0032](0032-the-learner-chooses-each-card-familys-daily-budget.md)). An entry names the
  registered focus tags its structure practises in a `focus` list, validated against the focus
  registry, each introduced at or below the entry's level; those tags are its shape's pull. This is the one place an authored pattern entry names
  tags itself, because the structure cannot be read off a citation form the way a Rektion frame
  can.
- **Evidence is unchanged.** An `umformung` grade is card evidence in the pattern family: never
  an attempt, never accuracy, mastery, probes or `weakFocuses`.

## Consequences

- No new grader, card family, store key or snapshot version. A deck file, one schema field, one
  kind in each table that enumerates kinds, and a card layout that gives a clause-length gap its
  own line.
- A frame with several admissible orders costs an `accept` entry each. A frame that would need
  more than a handful is too open and is rewritten, not listed out.
- The validator can check `from` and the two-word minimum. That the filling adds no vocabulary is
  checked by token overlap, which catches a new noun and cannot see a changed sense; the review
  of each frame stays with the author and the owner.
- Entries stop at B1, as every Muster level does. B2 structures (*indem*, *je … desto*, nominal
  style) wait for the Muster levels to open.
- Referenz lists Rektion, Kollokation and Redemittel from their decks. `umformung` gets no
  Referenz page here: *Satzverbindungen* already holds the connectors and their word order.
