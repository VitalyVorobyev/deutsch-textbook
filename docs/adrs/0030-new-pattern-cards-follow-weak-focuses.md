# ADR 0030: New pattern cards follow the learner's weak focuses, and every kind keeps a floor

Status: accepted · 2026-12-19

## Context

[ADR 0029](0029-pattern-cards-are-a-second-card-family.md) gave pattern cards a small daily ration
of their own, and said nothing about which never-seen cards spend it. The runtime alternated
Formen and Muster and rotated the three Muster kinds. Formen is mostly plurals (955 of the 1,148
Formen cards) and took its cards in curriculum order, so plurals set the pace: in six simulated
days on the owner's snapshot, plurals took 11 to 13 of the 30 new cards and strong verbs 2 to 4. The
learner's evidence points the other way. ADR 0029 itself names the Präteritum and the Partizip II
as the forms that fail. The weakness signal (`weakFocuses`) was already computed for mixed
training, and nothing on the pattern side read it.

A pattern card carries no `focus` tag. It writes no attempt, so it has never needed one.

## Decision

**Fresh pattern cards are ordered by the learner's weak focuses first, then by level, under the
same ration.** Each pattern card has a *shape*, derived from its content at build time: a
noun's plural, a verb's principal parts, a Rektion frame read off its citation (verb or reflexive
frame, bare case, noun frame, the preposition's fixed case), a Kollokation or a Redemittel. One
table maps each shape to the registered focus tags whose weakness it practises. A shape with no
honest tag (Redemittel) gets no pull.

The order runs over five kinds: plural, verb, Rektion, Kollokation and Redemittel. First comes
one card from every kind that has introduced nothing for a few days: the floor, so a kind no weak
focus pulls is delayed, never starved. Next come the cards whose shapes practise a weak focus,
their kinds taking turns, worst focus first. Everything else follows by rotation, the kind with
the fewest cards started first. The deck gate, the level gate and a Formen card's wait for its
word's production card all apply before the order, so the order never decides whether a card may
be dealt. Every surface plans through the one queue rule, so the daily session and the Karten run
deal the same cards in the same order.

**Reading the weakness signal is the only new link between the two evidence classes, and it runs
one way.** The order reads `weakFocuses` from the attempt log. A pattern grade still writes no
attempt, so it never moves `weakFocuses`, accuracy or mastery. ADR 0029's row in the evidence
table stands unchanged.

## Consequences

- Measured on the owner's 2026-12-19 snapshot by a scratch script that runs the real queue rule day by
  day, grading each dealt card Good, with vocabulary held still. The six-day head (30 cards)
  changes from plurals 11–13, verbs 2–4 and 5 each of the Muster kinds (three runs; the old Formen
  order had shuffled ties) to Rektion 15, verbs 4, Kollokation 4, Redemittel 4 and plurals 3.
  Fourteen of those Rektion cards are the frames whose preposition governs the accusative, which
  `akkusativ-praepositionen` (3.5 errors in 9 attempts) pulls. Every kind first appears by day 2.
  After those 14 cards the order rotates evenly: 30 days give 27 to 39 cards per kind, where the
  old order gave 60 plurals and 15 verbs.
- `praeteritum-vollverben` sits at 31 % over its last 30 attempts, under the weak bar of 35 %, so
  today it pulls nothing. Two more wrong answers would cross the bar, and the verbs then take 10 of
  the first 30 cards. The order follows the training signal; it does not run a weakness measure of
  its own.
- Splitting Formen into plural and verb also changes the order with no weak focus at all: verbs
  get a fifth of the slots instead of what curriculum order left them.
- The shapes are a few bytes per card in the session corpus file and on the Karten page. A card
  id does not change, and no stored field is added.
- The order reads attempts without the item-revision lookup that mixed training applies, because
  neither the Karten page nor its run loads the exercise sets. An attempt on a retired revision
  therefore still counts here. For the tags the table names, the two weak lists agree on this
  snapshot.
- Rejected: a weighted share per kind by error rate, which needs a gain constant with no evidence
  behind it; a lower weak bar of our own for this queue, which would be a second definition of
  "weak"; ordering by failed delayed checks, which needs the exercise sets on every planning
  surface; and inventing tags for plural formation or Redemittel, because a false tag misleads more
  than a missing one.
