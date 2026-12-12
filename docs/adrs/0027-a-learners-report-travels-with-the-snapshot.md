# ADR 0027: A learner's report of a mistake is learner state, and it reaches the shared queue with the snapshot

Status: accepted · 2026-12-12

## Context

The owner learns with the app and finds its defects while he learns: a card that reads
*der Schmerzen*, a cloze no answer can fill, a page that breaks on the phone. He wrote them into a
text file from memory after the session, so the item he meant, the answer he had typed and the
language he read the explanation in were lost before the defect reached an authoring session. He
asked for a way to report mistakes and bugs from inside the app.

The app is local-first ([ADR 0006](0006-local-first-durable-learner-state.md)). It works offline, on
the phone and in the desktop shell, and the only channel from a device to the owner's machine is the
snapshot. The snapshot is synced as opaque bytes ([ADR 0007](0007-opaque-snapshot-sync-and-approval-accounts.md))
and pulled to `progress/<profile>/`, where every authoring session already reads it. The owner and
Claude already work one queue of findings ([ADR 0014](0014-material-governance.md)).

## Decision

**A report is learner state.** It is kept on the device under its own progress key, exported with
the snapshot, and merged as a union by its id. It names what it is about the way the rest of the
learner state does: an exercise item by its set and item id (and the revision the learner saw), a
card by its card id, anything else by the page it was filed from. It carries the learner's answer
when there was one. It is immutable once written, it is never an attempt, and it changes no
scheduling or evidence.

**Nothing is sent when the learner presses Send.** The report leaves the device with the next sync
or export, like every other piece of progress. The snapshot version is raised for it, so a client
too old to know reports refuses a new snapshot instead of stripping them and pushing the result.

**Intake files it into the shared queue on the owner's machine.** `bun run queue --reports` reads
the newest local snapshot of a profile and files every report the queue has never filed as the
owner's finding, waiting for Claude, on the most precise target the queue has: an item in its
file, a deck's file, a topic, or the app page itself. Each filed id is kept in a committed list in
the queue file, so a report is filed once even after its entry is closed and deleted. Plain
`bun run queue` says when the newest snapshot holds reports that were never filed.

**Rejected.** A Worker endpoint: a new authenticated write surface open to abuse, and no use
offline. A mailto or issue link: it leaves the app and loses the item's identity and the answer.

## Consequences

- One control serves every exercise type, the back of every flashcard and every page, and a report
  costs no server change and no new account permission.
- A report reaches the queue only after a sync and a pull. That is the same delay every piece of
  evidence already has.
- Only a profile whose snapshot the owner pulls is collected. Reports written under other accounts
  stay in their own snapshots in R2 until an intake over R2 is designed.
- The device never deletes a report, so the list only grows. A report is a few hundred bytes, and
  intake skips the ones already filed.
- Operational detail is in [`../architecture/cloud-sync.md`](../architecture/cloud-sync.md) and
  [`../architecture/runtime-contracts.md`](../architecture/runtime-contracts.md).
