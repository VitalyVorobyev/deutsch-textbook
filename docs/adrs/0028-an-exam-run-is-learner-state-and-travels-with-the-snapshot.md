# ADR 0028: A finished exam run is learner state, and it travels with the snapshot

Status: accepted · 2026-12-12

## Context

The Prüfung pages hold two kinds of exam practice. The official Goethe sets run in a simulator
over materials that exist only on the owner's machine ([ADR 0009](0009-third-party-and-official-material.md)).
Its finished runs were kept in the browser's local storage of the device they were sat on, never
in the profile and never synced. [ADR 0003](0003-the-evidence-model.md) states this in its row for
the simulator: a separate local store, never synced. The course's own exam-format sets are
ordinary exercise sets. Their answers are attempts, but nothing records that a module was sat
through, so the page could only say what was done today.

The learner sits these exams to see where he stands, and asked for two things: his attempts kept
and shown, as the Leben-in-Deutschland mock runs are, and a way to see why a module scored what it
did after the result screen is gone. A run kept on one device answers neither for the phone, and
an own-set module leaves no trace of which answers were wrong.

## Decision

**A finished exam run is learner state.** It is kept in the profile under its own progress key,
exported with the snapshot and merged by its identity, for both kinds. This supersedes the
"separate local store, never synced" part of ADR 0003's row for the Goethe simulator. The rest
of that row stands: an exam run is calibration. It never counts toward mastery, tiers, probes or
weakness, and an own-set run never adds an attempt, because its answers are attempts already.

**A run holds what the learner produced and the scores, nothing of the official material.** An
official run keeps the marks on the answer sheet, the text the learner wrote, the automatic score,
the self-assessment and the set's id, level and title. The tasks, recordings and answer key stay
in the local manifest. An own-set run keeps its score and, for each item it got wrong, the answer
given. The item itself is in the repository.

**A run is one module sat through in one sitting.** An official run is recorded when its sheet is
submitted. An own-set run is recorded when the last item of a round is answered, which is the set's
own rule for a finished round. A module left half done is no run. The one later change to a run is
the self-assessment of an official Schreiben part, and the copy that carries it wins the merge.

**A past run opens on its mistakes wherever its items can be shown.** An own-set run shows every
wrong item with the answer given, the right answer and the explanation, on any device. An official
run shows its items beside the key only where the materials are. Elsewhere its score is listed,
with a plain statement that the materials are not on this device.

**The device-local history moves into the profile once.** On the first visit to a Prüfung page
after the change, the runs stored on that device go into the active profile.

## Consequences

- The history is the same on every device of an account. On the phone, an official run is a score
  and a date, because its review needs the materials.
- The snapshot version is raised, so an older app refuses the new snapshot instead of dropping the
  runs and pushing the rest. Every device must be updated before it syncs again.
- The learner's own Schreiben texts from official runs travel in the snapshot. They are his
  writing, as the drafts of open writing tasks already are.
- The list is capped to its newest 300 runs, enough for dozens of sittings of every module. Full,
  it is about 430 KB before compression, counted by serialising 300 official runs that each carry
  30 marks and two texts of 400 characters.
- A device-local history that was never opened on a Prüfung page goes into whichever profile is
  active when the page is first opened.
- Operational detail: [`../architecture/exam-trainer.md`](../architecture/exam-trainer.md),
  [`../architecture/cloud-sync.md`](../architecture/cloud-sync.md) and
  [`../architecture/runtime-contracts.md`](../architecture/runtime-contracts.md).
