# The team

Work on Deutsch-Atlas is done by a lead and six specialist agents. The agents are defined in
[`.claude/agents/`](../.claude/agents/); this file is the contract they share.

## Roles

| Role | Owns | Edits |
| --- | --- | --- |
| **Lead** (the main session) | the plan, every decision, the ruling on any German sentence, the final read of each diff, all merges | anything, and alone the shared files below |
| `course-author` | new material inside an approved scope | `content/`, the rows of `data/` its scope names |
| `language-editor` | natural Russian, Ukrainian and English | explanation prose only |
| `course-reviewer` | the independent read of material | nothing |
| `app-engineer` | app, Worker, packages, instruments, CI | code and its tests |
| `audio-producer` | recordings, from script to published file | Tonwerk's store and what it publishes |
| `steward` | true documents, a clean backlog | documents named in its brief |

The owner is not on the list because nothing waits for the owner: the owner reads finished work in
Redaktion and in a release, and files what they find in the queue.

A user-level agent, `disk-keeper`, watches the disk of the whole machine.

## Rules

1. **As many agents as the work has independent parts**, and never two on the same files. What limits
   the number is the machine (rule 7), the free disk space, and how much finished work the lead can
   still read properly before it goes stale on its branch.
2. **Each writing agent has its own worktree** (`isolation: "worktree"`) and runs `bun install` there
   first. The exceptions are `audio-producer`, which needs the main checkout, and an agent whose
   brief says it shares the tree; that one runs no git command.
3. **An agent commits on its own branch and never pushes, opens a PR or merges.** The lead reviews
   the diff, rebases it on `main` and ships it.
4. **One pull request is open at a time.** The next one waits as a finished local branch.
5. **Only the lead writes the shared files:** `CHANGELOG.md`, `data/review-ledger.yaml`,
   `data/redaktion-queue.yaml`, `docs/backlog/`, `docs/roadmap.md`. Agents put the text for them in
   their report.
6. **Nobody reviews their own work.** New material and language waves go to `course-reviewer`; the
   lead reads code.
7. **The machine is shared.** One full test run, build or render at a time across the team. An
   agent runs the checks for what it changed; the lead runs the full gates before a push. Independent
   checks run in parallel, never more than three.
8. **Stop and report** when the scope is wrong, a rule contradicts the brief, or the same fix has
   failed twice. A clear blocker is a result.

## A brief

An agent starts with nothing but its brief. It names:

- the goal, and what the learner or developer has afterwards;
- the files it owns, and the files it must leave alone;
- what is already decided or ruled out;
- the checks that prove it done;
- the model, when it differs from the role's.

Pass the rule's location, not a copy of the rule.

## The lead's read

A report says what an agent meant to do. Before shipping, the lead reads the diff itself; for items,
all fields of each item; for a language wave, a sample from every file and every claim about Russian
or Ukrainian. A finding goes back to the agent that wrote it, with its context intact, once. What is
still wrong after that the lead fixes.
