# Backlog · Tonwerk

The audio studio: UI and engine. The format and the ID rule are in the [backlog README](README.md).
The studio's contract is [ADR 0012](../adrs/0012-editorial-tools-and-the-tonwerk-studio.md).

## Doing, in order

The owner has put the studio first and the learner integration after it. The roster and the editor
come first so that the course's audio is produced in the finished tool. Recordings are cast from the
character records
([ADR 0016](../adrs/0016-lessons-are-tasks-and-a-cast-carries-them.md)).

- **TON-5 · Produce, then wire into learning.** Every `audio-comprehension` item plays a
  recording, its own or its task set's, and every recording the listening plan names is published
  (`bun run listening:inventory`); the `listen` items still speak in the browser's voice, and no
  Lesetext has narration.
  After an answer, an `audio-comprehension` item already replays any one line, follows the
  transcript and plays slower; every published recording carries turn cues. The roster speaks
  through its designed voices on `qwen_tts_designed` (ADR 0013), and a dialogue publishes on its
  automatic QA with `scene publish-checked`.
  - **Production order:** narrations, then recasting the published dialogues still on preset
    voices to the roster.
  - **Narrations need a publisher.** `scene publish` refuses a `narration` scene
    (`scene/publish.py`, gate `kind`), so nothing writes `content/reading-audio/`.
  - **Learner app:** `listen` items may cut a turn from a recording instead of TTS.
  - **Narrations need a plan first.** No file lists which readings should be narrated, so
    Redaktion's census cannot show them as absences the way it shows planned scenes (ADR 0014).
    Plan them where the scenes are planned, before producing any.
  - **First step:** the narration plan: which Lesetexte are narrated, in which voice, beside the
    scene plan.

- **TON-6 · Recast from the character records.** Each cast member speaks through one roster voice
  that speaks nobody else, and the other roster voices speak the walk-on roles. No new voice is
  designed ([ADR 0018](../adrs/0018-the-twelve-roster-voices-are-the-whole-pool.md)). Every
  level-owned recording (checkpoints, placements, Prüfung sets) is cast that way. The topic
  recordings that still break the rule wait in `recast_pending` (`data/speaker-registry.yaml`).
  Each recast re-synthesises the recording and removes its entry, and the ceiling in
  `tests/characters.test.ts` drops with it. A recast revises the scene still held in the engine
  store. It adopts the walk-on voice for the breaking roles only, then renders, runs QA and
  publishes with `scene publish-checked --yes --repo <root>`. The script stays word for word.
  Converting a topic to a task set (CON-10) replaces its recordings, so a topic recording is worth
  recasting only when its conversion is far off. At least one third of each level's recorded
  listening time stays with walk-on voices (`bun run listening:inventory`). First step: none until
  CON-10's order is set; then recast the topics it leaves for last.

- **TON-7 · Rename the two cast voice ids at the recast**
  ([ADR 0026](../adrs/0026-a-cast-voice-is-shown-under-its-characters-name.md)): `jonas` → `timo`,
  `anna-keller` → `frau-kern`. The id is part of every scene hash, so it moves in the change that
  recasts the last recording still using it (TON-6), together with the cast records' `voice`, the
  two designed sidecars' `character` label in the engine store and `voice-designs.yaml`. The
  legacy speaker Jonas, and item ids that contain *jonas*, are a different thing and stay.
- **TON-8 · Two cast voices are younger than their people.** Frau Kern is 70 and speaks through a
  voice designed as a woman "around forty"; Mira turns 30 and her design says "early twenties"
  (`apps/tonwerk/engine/evaluation/voice-designs.yaml`). ADR 0018 designs no new voice, so this
  is the owner's judgement from listening. First step: the Hörprobe of
  `ls-gesellschaft-zusammenleben-aufgabe-01`.

## Open defects

- **P22-14 / P22-16 · Delivery timing.** Per-line lead and trail silence compound with
  `pause_after_ms` (~1.4 s dead air at a normal turn).
  Both re-synthesise, so pay for them when the published dialogues are recast to the designed
  voices (TON-5). Measure words per second of voiced audio (the preset voice's median is 2.92 in the `voices-2026-10-31` run's `run.json`).
- **P22-10 · Some published recordings miss their planned window**, most of them at A2. The
  Bibliothek marks them *zu kurz* or *zu lang* (`ls-arbeit-beruf-01` runs 24 s against 40–50,
  `ls-lernen-zukunft-01` 44 s against 65–85). Fix the script, never the window, in the recast to
  the designed voices that re-synthesises them anyway (TON-5).
- **P22-6 · Freesound URLs are matched by prefix** (`sources.py`). Parse the URL and require the
  sound-id segment to equal `sound_id`.
- **TON-10 · The published A1 and A2 recordings predate the level pace.** A render now multiplies
  every dialogue line by its level's `level_pace` (`data/acoustic-difficulty.yaml`: A1 ×1.085,
  A2 ×1.15, B1 and B2 ×1.0, from `atlas-listening measure-pace` over the official Hören recordings
  and `content/listening/<level>/`), and a recording speeds up only when it is rendered again. The
  78 rendered from scenes (`cue_source: render`; A1 14, A2 64) are a re-render: their takes are all
  in the asset store, so `scene render`, `scene qa` and `scene publish-checked` re-pace them without
  synthesis. 25 of them (A1 1, A2 24) are estimated to fall under their planned window by one to
  nine seconds (the speech in each timing table, shortened by the factor), where they now fit:
  the windows were sized to the slower takes, and whether the window or the script moves is the
  owner's call (P22-10 says the script). The 31 published before scenes (`cue_source: whisper-aligned`; A1 10, A2 21) need
  re-synthesis: convert, cast and render them in the recast to the roster (TON-5), where the level
  pace applies by itself. First step: the A2 re-render.
- **TON-11 · The asset store never lets go of a take no kept render uses**, and `scene reap` cannot
  remove one. First step: list the takes that no render manifest, scene or evaluation names, with
  their size, before writing any deletion.
- **TON-16 · Generated room beds can end in a loud knock, and no check hears it.** Two 45 s beds for
  `ls-kasus-bedeutung-01` had a peak of -11 dBFS in the last second, which came back each time the bed
  looped; automatic QA passed the scene. First step: measure the last second of every bed a published
  scene uses against the rest of the bed, and list the scenes that stand out.
- **TON-12 · ADR 0013 says speaker and pace QA gate publishing; the code only reports them**
  (`graph/scene_qa.py`). Speaker similarity separates men from women and little else (CON-10), so the
  code may be right. Decide it with a new ADR or a gate.
- **TON-13 · Narration has no way to be published.** `scene publish` refuses a `narration` scene, the
  `narrate-reading-text` skill sends its reader to an exporter that does not exist, and the validator
  does not read `content/reading-audio/`. First step: the publisher, before the narration plan of
  TON-5 is worked.
- **TON-14 · Hörprobe shows only recordings with two or more speakers**, so an audio guide or an
  announcement is never offered to the owner's ear. First step: drop the condition and check that the
  view works with one voice.
- **TON-15 · Very short recordings miss the loudness target.** The render normalises in one pass
  (`LOUDNORM` in `graph/nodes.py`, target −19 LUFS), and a clip of a few seconds gives that filter too
  little to measure: the recordings `ls-aussprache-*` came out between −14.9 and −19.6 LUFS (integrated
  loudness of each published file, `ffmpeg -af ebur128`). First step: measure first and apply one fixed
  gain in a second pass, for new renders only; then render the short files again.
