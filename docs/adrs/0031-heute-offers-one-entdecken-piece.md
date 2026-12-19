# ADR 0031: Heute offers one Entdecken piece a day, and a piece read to its end is remembered only to not offer it again

Status: accepted · 2026-12-19

## Context

Entdecken is optional reading from and about the real world: places, people, documents and
stories, at every level, read to practise German and to learn something. It sits outside the
course spine, and [ADR 0003](0003-the-evidence-model.md) gives opening a piece no evidential role:
no mastery, no review debt, no completion state. The Entdecken authoring contract also kept it out
of every automatic recommendation. The result was material that nothing on the daily path led to: a
learner who opens the app, does the day's session and closes it never meets it.

An offer that repeats what was already read is noise, so the offer needs to know what was read.
Opening a piece is not reading it: a page opened by mistake, glanced at or scrolled straight to the
bottom must not end its turn.

## Decision

**Heute offers one Entdecken piece a day**, as a single optional line below the day's work. The
offer is not part of the session plan, not a step of the session and never part of any "done"
count. It is chosen within the learner's reached level, the same level the gate on dealt material
reads, from the highest level that still has an unread piece. It rotates by day, deterministically,
never at random: consecutive days offer different pieces whenever more than one is left, so a
piece the learner passes over is not the offer every day.

**A piece counts as read when the learner reaches the end of its text after at least the time its
German words take at a fast reading speed.** This is a heuristic with a deliberately low bar: it
rules out the open, the glance and the fast scroll, not a slow reader. A piece short enough to fit
one screen still waits out the time. There is no button and nothing to confirm.

**The day a piece was first read is recorded, and nothing reads that record but the offer.** A
piece read on an earlier day is not offered again; an opened, unread piece stays on offer. Once the
day's piece is read, the line is gone until the next day. The record is learner state: kept in the
profile under its own key, exported with the snapshot and merged by piece, the earlier day winning,
so one device does not offer what another saw read.

This extends ADR 0003's row for opening a discovery piece: reading one still yields no mastery, no
review debt and no completion state. The record is never shown: no checkmark, no count and nothing
on the piece or the Entdecken index.

## Consequences

- Entdecken reaches a learner who never visits its tab, at the cost of one line on Heute.
- The snapshot version is raised for the new key, so an older app refuses the new snapshot instead
  of dropping the record and pushing the rest. Every device must be updated before it syncs again.
- A piece read from a topic page or the index counts as read just as the offered one does.
- "Read" is time on the page and the end in view, not comprehension. A learner who leaves the tab
  open at the bottom long enough has read the piece as far as the record knows; the cost of that
  error is one piece not offered, which the Entdecken tab still lists.
- The offer does not adapt to ratings, topics or interests. It is a rotation, not a recommender,
  and it does not move learners above their level.
- Operational detail: [`../architecture/runtime-contracts.md`](../architecture/runtime-contracts.md)
  and [`../authoring/future-content-directions.md`](../authoring/future-content-directions.md).
