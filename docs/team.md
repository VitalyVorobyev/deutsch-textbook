# The team

Work on Deutsch-Atlas is done by a lead and six specialist agents. The lead is the architect: it
plans, decides, briefs the agents and ships. The agents are defined in
[`.claude/agents/`](../.claude/agents/); this file is the contract they share.

They run as Claude Code *subagents*, not as the separate *agent teams* feature. A teammate there
works in the main checkout whatever its definition says about worktrees, and does not get the
skills its definition preloads. A subagent keeps its context, so a follow-up goes to the same one.
A session reads the definitions when it starts: after changing one, start a new session before you
rely on it.

## Roles

| Role | Owns | Edits |
| --- | --- | --- |
| **Lead** (the main session) | the plan, every decision, the ruling on any German sentence, the lead's read (below), all merges | anything, and alone the shared files below |
| `course-author` | new material inside an approved scope | `content/`, the rows of `data/` its scope names |
| `language-editor` | natural Russian, Ukrainian and English | explanation prose only |
| `course-reviewer` | the independent read of material | nothing |
| `app-engineer` | app, Worker, packages, instruments, CI | code and its tests |
| `audio-producer` | recordings, from script to published file | Tonwerk's store and what it publishes |
| `steward` | true documents, a clean backlog | documents named in its brief |

The owner is not on the list because nothing waits for the owner: the owner reads finished work in
Redaktion and in a release, and files what they find in the queue.

A user-level agent, `disk-keeper`, watches the disk of the whole machine.

## The path of new material

1. **Brief.** The lead fixes the scope.
2. **Author.** One `course-author` per unit or set writes it and commits.
3. **Review.** `course-reviewer` reads all of it and reports. Scripts come first in the report,
   because nothing is recorded before its script is cleared.
4. **Fixes.** The author applies the findings, or says why one is wrong.
5. **Second read.** The same reviewer reads **only the fixes**. A repair can bring in a new false
   rule, and nobody else would see it.
6. **Recording.** `audio-producer` renders the cleared scripts.
7. **The lead's read,** then the gates and the pull request.

A language wave takes the same path, with `language-editor` as the author and no recording.

## Rules

1. **As many agents as the work has independent parts**, and never two on the same files. What limits
   the number is the machine (rule 7), the free disk space, and how much finished work the lead can
   still read properly before it goes stale on its branch.
2. **Each writing agent has its own worktree** and runs `bun install` there first. Authors, editors
   and engineers get one from their definition; `steward` gets one when its brief lets it edit. A
   new worktree starts from `origin/main`, so a brief that builds on unmerged work names the branch
   to start from. Never symlink `node_modules` from another checkout: the workspace packages would
   resolve to that checkout's sources. `audio-producer` needs the main checkout. An agent whose
   brief says it shares a tree runs no git command.
3. **An agent commits on its own branch and never pushes, opens a PR or merges.** The lead reviews
   the diff, rebases it on `main` and ships it.
4. **One pull request is open at a time.** The next one waits as a finished local branch.
5. **Only the lead writes the shared files:** `CHANGELOG.md`, `data/review-ledger.yaml`,
   `data/redaktion-queue.yaml`, `docs/backlog/`, `docs/roadmap.md`. Agents put the text for them in
   their report.
6. **Nobody reviews their own work.** New material and language waves go to `course-reviewer`; the
   lead reads code.
7. **The machine is shared.** One full test run, build or render at a time across the team, and
   none of the first two while a recording renders: the speech model alone can fill the memory. An
   agent runs the checks its role has in the table below; the lead runs `bun run gates` before a
   push. A brief never asks for more than the table.
8. **Stop and report** when the scope is wrong, a rule contradicts the brief, or the same fix has
   failed twice. A clear blocker is a result.
9. **One agent per unit or batch.** A finished agent is kept for questions about its own work. The
   next batch starts a new one, which reads the rules afresh.

## Checks by role

| Role | Runs | Leaves to the lead |
| --- | --- | --- |
| `course-author` | `bun run validate`, `bun run counts` once its material is complete, the instruments its scope names, the test files its change touches, `gradeTranslation` on every accepted answer | the full suite, the build |
| `language-editor` | `bun run validate`, `bun scripts/prose-only-diff.ts <base>`, `bun scripts/explanation-style.ts` | the full suite, the build |
| `course-reviewer` | read-only instruments and `gradeTranslation` | everything else |
| `app-engineer` | `bun run check`, `bun run lint`, the tests of what it changed; a build when a browser check needs one | the full suite |
| `audio-producer` | the engine's own QA, `bun run validate` and `bun run counts` after publishing, `test_scene_convert` | the full suite, the build |
| `steward` | the command each statement cites | everything else |

## A brief

An agent starts with nothing but its brief. It names:

- the goal, and what the learner or developer has afterwards;
- the files it owns, and the files it must leave alone;
- the branch to start from, when it is not `main`;
- what is already decided or ruled out;
- the checks that prove it done;
- the model, when it differs from the role's.

Pass the rule's location, not a copy of the rule.

## A report

The details go into a file in the scratchpad, with file, line and replacement for each finding. The
message holds the verdict, the counts, the worst five, what was not checked, and the path. The lead
reads many of them, and a long message pushes earlier work out of its context.

## The lead's read

A report says what an agent meant to do, so the lead reads the work itself, by risk:

- **in full:** code, schemas, tests, rules and documents; every ruling on German; every fix of a
  material finding; every claim about Russian or Ukrainian the reviewer marked as doubtful;
- **as a sample from every file:** items (all fields of each one read), articles, explanation prose
  and word notes;
- **not read:** generated files, which their own checks compare.

A sample with a material defect means the file goes back whole. A finding goes back to the agent
that wrote it, with its context intact, once. What is still wrong after that the lead fixes. The
pull request says what was sampled, never that everything was read.
