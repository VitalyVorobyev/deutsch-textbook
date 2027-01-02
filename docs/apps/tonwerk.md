# Tonwerk: the audio studio

Tonwerk is where the course's listening audio is made: scenes are written, rendered by a local
model, measured by machine, and published into `content/` once the measurement passes. A person's
approval is optional, for the scenes you choose to listen to first. It is the **only**
interface to the studio — the server-rendered forms it grew up beside were deleted.

Two programs are involved, and one command starts both:

- **the engine** — a Python program (`atlas-listening`) that owns the database, the models, the
  renders and the publish path. It listens on `127.0.0.1` only, and nothing else may reach it.
- **Tonwerk** — a React app that talks to that engine over HTTP with a bearer token. It opens no
  files, knows no host and no port, and imports nothing from the repository except the Scene
  contract.

Everything you do as an operator happens in Tonwerk. The engine's command line is for installing
it and for the jobs Tonwerk deliberately does not carry.

## Before you start

- **Bun**, and `bun install` run once at the repository root.
- **Python 3.12** and [`uv`](https://docs.astral.sh/uv/).
- **`ffmpeg` and `ffprobe` on the PATH.** `doctor` checks for them; the render pipeline is built on
  them and fails late without them.
- **Apple Silicon**, for the real synthesis and sound engines — both run through MLX.
- **Rust**, only to build the desktop app.

You can start the engine and browse Übersicht, Bibliothek, Prüfung, Hörprobe, Klangbibliothek and
Figuren with no model weights installed at all. You need the models only to **render**.

## Install it once

```sh
bun install
cd apps/tonwerk/engine
uv sync --extra test --extra mlx
./install-qwen.sh                          # the speech runtime; again after every `uv sync`
```

`uv sync` removes the speech runtime, so `install-qwen.sh` comes after every sync. Übersicht shows a
**Werkzeugkette** panel whenever a tool, runtime or model is missing, with the command that fixes it;
`uv run atlas-listening doctor` prints the same report.

## Start it

As a desktop app:

```sh
bun run tonwerk:app     # builds apps/tonwerk/src-tauri/target/release/bundle/macos/Tonwerk.app
```

Open `Tonwerk.app`. It starts the engine of the checkout it was built in, opens the studio signed
in, and stops the engine when you quit. A first start that cannot find that checkout asks for the
folder and remembers it. The engine's output goes to
`~/Library/Logs/dev.nonvision.deutsch-atlas.tonwerk/engine.log`, and a failed start shows its last
lines in the window.

Or in a browser tab:

```sh
bun run tonwerk:start   # rebuilds the UI if it changed, then opens a signed-in tab
```

Both start the engine on a free port. `Ctrl-C` in that terminal stops it.

### While working on Tonwerk itself

Start the engine on the port the Vite dev server proxies to, and Vite in a second shell:

```sh
bun run tonwerk:start --port 8765 --no-browser
bun run tonwerk         # http://localhost:4340
```

Vite proxies `/api` to `127.0.0.1:8765`, which is what makes the bearer token travel same-origin
with no CORS configuration on the Python side. `TONWERK_ENGINE` points it somewhere else. To sign
in, open `http://localhost:4340/` with the `#code=…` of the link the engine printed.

## The token

The engine mints it per run and **never writes it to disk**. The desktop app hands it to its window
directly. In browser mode the engine opens the tab with a launch code that it trades for the token
**once**. The tab keeps the token until it closes. A second use of the same link is refused.

So the token screen, *Mit der Engine verbinden*, is a fallback. You land there when a tab outlived
an engine restart, or when a launch link was already spent. Start Tonwerk again, or paste the
`API bearer token` line the engine printed at start.

## The seven sections

The rail down the left lists them in the order the work runs.

| Section | What it answers |
| --- | --- |
| **Übersicht** | the registry: what was commissioned, what is published, what the studio is working on, and what the exercises actually use — joined, so the disagreements are visible. Three panels are only findable in that join: `stale` published audio, recordings nothing asks a question about, and `audio-comprehension` items that fall back to browser TTS. |
| **Bibliothek** | everything the studio has made or was asked to make, in one searchable table: planned recordings (owned by a unit, or by an exam practice set), Lesetext narrations, and studio scenes no plan owns, such as a fork. |
| **Lesetexte** | the narration queue: one row per Lesetext, keyboard-driven, your position kept in the address. |
| **Prüfung** | the review queue — every scene the machine has measured and nobody has judged, longest wait first. Reviewing is optional: a scene whose check passed can be published without it. |
| **Hörprobe** | the published dialogues, played one after another and judged by ear; a problem goes into the shared queue. |
| **Klangbibliothek** | every sound that can be placed, imported or generated, and the one place to make a new one. |
| **Figuren** | the casting roster, its demo takes, each person's portrait and further images, and the consented cloned voices under it. |

On Übersicht a tick on the level meter opens the Bibliothek filtered to that status. Every
Bibliothek filter lives in the URL, so "every stale B1 row" is a link rather than a set of
instructions.

### The Bibliothek

- **Search** reads what a row says: the published transcript, else the studio's script, else the
  script the exercise items were written with. Every word you type must occur. A hit in the text is
  shown under the row.
- **Sammlung** is what owns a row: a unit, an exam practice set (`pruefung-a2-1-hoeren`, …), a
  Lesetext's topic, or *Studio* for a scene no plan owns.
- **Länge** is the published length beside the window the plan asked for, marked *zu kurz* or *zu
  lang* when it misses. Fix the script, not the window.
- **Aufgaben** counts the items that play a recording. An exam recording that is not published yet
  shows *für N*: the items it is planned for.
- **Abzweigen** copies a scene's newest revision into a new draft project, for a variant or a
  rewrite. The copy starts unsigned and remembers where it came from.
- **Archivieren** puts a studio scene out of the default view and out of the Prüfung queue.
  Nothing is deleted; *Archiv zeigen* brings it back. Planned rows cannot be archived, because a
  plan entry is work still owed.
- **Speicher** shows what the studio holds on disk and how much of it *Speicher aufräumen* would
  really free. It removes only what can be computed again: the renders of older revisions, the
  separate tracks of finished recordings, and files in between. What stays: every spoken take,
  every generated sound, the master and MP3 of signed and published recordings and of each
  project's two newest revisions, and everything about a scene still in work. Publishing a scene
  clears its tracks by itself. While something renders, the clean-up refuses.
- After a clean-up a published scene still plays whole in the editor, but its lines no longer play
  one by one and the timeline has no waveforms. *Rendern* brings them back without speaking anything
  again. If ffmpeg was updated in the meantime, the scene then needs a new check and a new publish.

## Walkthrough: narrate a Lesetext

1. Open **Lesetexte**. Filter to a level; `J`/`K` walk the rows and the position is kept in the
   address, so closing the tab does not lose your place.
2. Press **Szene anlegen** on a row that has no scene yet. The profile picker's first option sends
   nothing and lets the engine's own rule choose from the text's id, level and kind — take it unless
   you have a reason not to. `Enter` deliberately does **not** create: the engine cannot delete a
   scene project, so an accidental repeat in a queue this long is irreversible work.
3. The row now opens its scene. The editor has three modes, which are three questions in the order
   they are answered:
   - **Skript** — the cast and the words. Cast first: a line's `role` is a join key into the cast
     and nothing else relates them. An utterance's id can be edited only while it is new, because
     the timing table, the QA report and any attached exercise all name a line by it.
   - **Szene** — everything that is not the words: the room, the device, the difficulty preset and
     the background. Every picker is filled from the engine, so a renamed room disappears here
     rather than failing at render time. Beneath the room sit its share, reverb time (RT60),
     pre-delay and damping for this scene only, each field showing the room's own value; an empty
     field, or the room's own number, changes nothing, and another room clears them.
   - **Mischung** — what the render actually produced, and the two buttons that produce it. Its
     **Pult** sets each line's level, its three equalizer bands (low, mid, high) and its share of
     the room, and how far a background drops under speech. A line's **Ort · Inserts** button
     opens two things beneath it. First its place: pan, distance and the device it is heard
     through (a telephone, a station loudspeaker). Beside the device sit its high-pass, low-pass,
     level and room share for this line only, each field showing the device's own value; an
     empty field, or the device's own number, changes nothing, and another device clears them.
     Then its effects, in the order the render applies them: high-pass and low-pass (a cutoff,
     and how steep: each step adds 12 dB per octave), compressor and crusher. Each switches on at
     a gentle starting value and off by removing it; a low-pass always stays above its
     high-pass. The Pult edits the draft like every other field: a change is heard after saving
     and rendering again. An event's place and device are set the same way under **Szene**.

   Undo and redo work across all three modes, for everything since the last save: the arrow
   buttons beside **Verwerfen**, or `⌘/Strg + Z` and `⌘/Strg + Umschalt + Z`. A fader move or a
   typed number counts as one step. Inside a text field, the shortcut undoes your typing instead.
4. **Save.** `⌘/Strg + S`, and nothing autosaves. Saving creates a new immutable revision and
   returns the project to `draft`; the previous QA report and any previous approval described the
   audio of the previous text and do not follow it forward.
5. In **Mischung**, press ***<Variante>* rendern**. A cold render synthesises every line through the
   local model and takes about 30 seconds; a warm one is a cache walk and takes under three. The
   button carries its elapsed second, and the answer says how many nodes came out of the cache.
6. Press **Automatisch prüfen**. It transcribes the master and holds it against the script, and
   fails a scene whose background is missing from the mix. The
   timeline that appears is *measured* — where each turn, bed and event actually landed after pace,
   overlap and the difficulty deltas — not what the document asked for. A dialogue line is heard at
   its own pace times its level's pace from `data/acoustic-difficulty.yaml`, which brings A2 up to
   the exam's rate and A1 halfway to it, so an A2 line set to 0.86 plays at about 0.99. Each piece shows its own
   track's waveform. A click on the time scale plays the master from that moment, and a click on a
   piece (or Enter on it) plays that track alone, from where it starts.
7. To change the timing, drag on the timeline after a render:
   - **A line**: drag it to where it should start. It then has a fixed start, and the lines after it
     that had none follow it. Overlap and interruption are made this way. A line with a fixed start
     cannot be reordered in **Skript**; select it and press **Zeit lösen** to let it follow the
     previous line again.
   - **A sound event**: drag it to its moment.
   - **A background**: drag its body to move it, or one of its edges to change where it starts or
     ends. Its fades are drawn as ramps.
   - **The keyboard**: the arrow keys move the focused piece by 10 ms, and with Shift by 100 ms.

   The piece you moved shows its exact numbers under the timeline, where you can also type them.
   The timeline then shows where the next render would place everything, worked out by the engine
   from the recordings it already has. A dashed outline marks where the last render put it.
   **Entwurf hören** plays the last render's tracks at the new times, without the room or the
   loudness balancing; that is enough to hear whether two lines overlap as you meant. A line whose
   text, voice or pace changed has no recording yet, so until the next render there is no plan.
8. Read the report. A turn whose transcript check failed is outlined in red; that is the only place
   this app spends a colour on a verdict.
9. The scene is now `automatically_checked` and appears in **Prüfung**. If the check passed, it can
   be published as it is ([Publishing](#publishing)). Approving is not done here: a *freigeben*
   button beside the render button would put a signature one click away from the thing that
   invalidates it.

## Walkthrough: approve a scene

Approval is optional. Use it for a scene you want to hear before learners do; everything else is
corrected after use, by a revision and a republish. Open **Prüfung** and take the head of the
queue. The page runs in a fixed order — *hören · prüfen ·
entschieden* — and the order is part of what it produces.

1. **Listen, with the script collapsed.** Reading along makes a listener hear words that were never
   spoken, which is exactly what the intelligibility check exists to catch. The disclosure says so.
2. Read the QA report in full.
3. Work the checklist: **eight** separate toggles, each a full sentence, none pre-checked, with no
   "confirm all". Two of the eight are hidden when the scene has nothing for them to be about —
   `questions` needs an attached exercise, `context` needs non-speech material. The engine refuses
   an approval that omits a required one, so the toggles are the record, not a ritual in front of it.
4. **Freigeben**, with your name. The signature is bound to the sha256 of the master you actually
   played. If a re-render landed mid-review the engine answers 409 and the page tells you to listen
   again rather than silently re-signing.
5. Or **Ablehnen**, with a reason. That returns the scene to `draft` and leaves the render and the
   report where they are. A declined take is not published on its check alone: revise the scene,
   or approve it after all. A scene whose automatic check *failed* can only be declined here — the
   reason travels to the next version.

## Walkthrough: judge a batch by ear

Whether two voices can be told apart, or a pause is too long, is your judgement; no figure in the
studio makes it. **Hörprobe** lists every published recording with two speakers or more, with the
voice behind each role: a roster character, or a preset voice by name. *Stimmen* narrows the list
to the recordings on preset voices or to those with roster characters.

1. The pass starts at the first recording nobody has judged. **Space** plays and pauses it, **R**
   starts it again, **J** / **K** move to the next or previous one.
2. Give a verdict with one key: **1** *gut*, **2** *Tempo*, **3** *Pausen*, **4** *Stimme*, **5**
   *Aussprache*, **6** *Text*. The problems combine, so press each one that applies; *gut* clears
   them, and any problem clears *gut*.
3. **N** opens the note, for what exactly and where. **Esc** leaves it.
4. **Enter** files the verdict and plays the next recording nobody has judged.

Every key has a button with the key printed on it. A problem verdict becomes an entry in the
shared queue (`data/redaktion-queue.yaml`) on the recording's published record, as your finding,
with the text `Hörprobe: Pausen, Stimme.` and your note. Claude reads it at the start of a session,
like an entry filed in Redaktion. *gut* files nothing. Only this browser remembers it, against the
recording's current bytes, so a re-recorded file comes up again. **Neuer Durchgang** forgets every
*gut* and starts a new pass. A recording with an open queue entry stays judged until that entry is
closed.

The queue is written by the same module Redaktion and `bun run queue` use, which the engine runs
with Bun. If the engine cannot find Bun on its `PATH` or in `~/.bun/bin`, the recordings still play,
and the page says that verdicts cannot be filed.

## Figuren and their images

Each person of the course has a portrait and may have further images of the same person: scenes
for the serial characters, variants for the other roster voices. You generate them in ChatGPT from
the prompts in `data/prompts/2026-11-21-character-images.md` and save the full-size originals as

```
assets/images/<id>/<id>.png      the portrait
assets/images/<id>/<id>-1.png    the first further image, then -2, -3, …
```

where `<id>` is a cast record's id (`lena`, `timo`, `frau-kern`) or a roster voice's (`jonas`,
`anna-keller`). `assets/` stays on your machine; it is never committed. Then:

```sh
bun run characters:import            # every character that has a folder
bun run characters:import -- timo    # one character
bun run characters:import -- --check # what would change; writes nothing
```

The import writes the WebP files the course serves, `public/characters/<id>/` (a portrait 512 px
square under 120 KB; a further image twice: `<id>-<n>.webp`, 1024 px on its long side under 120 KB,
and `<id>-<n>-640.webp`, 640 px under 60 KB, which small screens are sent), and one record per
file in `data/asset-provenance.yaml`. It is safe to run again: an unchanged original writes nothing. It
lists the ids that have no folder yet, skips a file that does not follow the naming and says why,
and skips a character the prompt file has no prompt for.

Figuren shows the portrait on its card and the further images under it. A voice that speaks a cast
member carries that person's name and shows them too: the card of the voice `jonas` is headed
Timo, the card of `anna-keller` Frau Kern. The id underneath is the older label; it is part of
every published scene's hash, so it changes only when a recording is re-rendered.

The import never edits a character record. It says what to add to `content/characters/<id>.yaml`:
a `portrait:` line, which shows the face beside the person's name in listening transcripts and
"Wer sagt das?" questions; and, for a scene you want an episode to open with, an entry under
`scenes:` with a German `alt_de`. An extensive reading then names it as `scene: <id>-<n>`, only if
the picture answers none of that episode's questions
([ADR 0021](../adrs/0021-a-scene-of-the-cast-may-open-a-serial-episode.md)).

## Publishing

Publishing is the engine's, not Tonwerk's, and it takes a deliberate confirmation. A dialogue scene
is ready once its `natural` render passed the automatic check, or once you approved it. Look at the
plan first, then publish every ready scene:

```sh
.venv/bin/atlas-listening scene publish-checked --repo ../../.. --dry-run
.venv/bin/atlas-listening scene publish-checked --repo ../../.. --yes
```

`scene publish <slug> --yes` publishes one. Every published recording says what cleared it — the
automatic check, or your approval. An approval you gave is still held to the exact render you heard,
and a stale one refuses. A take you declined, a recording made by a test engine, and a designed voice
whose reference clip is not on this machine are refused too, each by name.

## Keyboard

| Key | Does |
| --- | --- |
| `⌘/Strg + S` | save the scene |
| `Space` | play / pause, inside a player region |
| `J` / `K` | next / previous row, in Lesetexte, Prüfung and Hörprobe |
| `Enter` | open the row; in Hörprobe, file the verdict and go on |

They are printed along the foot of the window rather than in a help page, and each one says where
it is live. Hörprobe's own keys (`1`–`6`, `R`, `N`) are printed on its buttons.

## Models

**Nothing is ever downloaded implicitly.** A running engine sets `HF_HUB_OFFLINE=1` for itself
and every process it starts, which makes that enforcement rather than a promise.

```sh
uv run atlas-listening models list
uv run atlas-listening models fetch <generator|qwen_tts|asr|speaker_qa>
./install-qwen.sh           # Qwen3-TTS, the speech engine
uv run ../../../scripts/download-qwen3-tts.py --variant base-1.7b   # the roster's designed voices
./install-stable-audio.sh   # Stable Audio 3 Small-SFX, the sound engine (~1.8 GB)
```

Both installers pin a revision, and both pins are checked before a generation runs.

## Which CLI commands you actually type

> **`bun run tonwerk:app` or `bun run tonwerk:start`, `models`, and `scene publish-checked`.
> Everything else happens in Tonwerk**, except bringing in images, which is
> `bun run characters:import` ([above](#figuren-and-their-images)).

The rest of `atlas-listening` serves the same scene pipeline from a shell:

- `sources import|list` brings in a licensed Freesound sound.
- `voices create|list|demo|revoke` manages consented cloned voices. `voices adopt-designed <run>`
  makes a voice evaluation's designed voices the roster's: it copies the reference clips into the
  studio's app data and writes each character's voice and pace into the character catalog.
- `generate-character-demos` makes the demo takes Figuren plays.
- `evaluate voices` compares candidate voice checkpoints on the roster and writes a blind
  listening page; `evaluate reveal` unblinds your choices. Nothing it makes can be published.
- The `scene` sub-app validates, creates, renders, checks and publishes one scene.
  `scene regenerate-corpus` converts, renders and checks the dialogues published before scenes
  existed in one process, and it stops before publishing. `scene archive`, `scene fork` and
  `scene reap` are the Bibliothek's three operations.

They are documented in [`../../apps/tonwerk/engine/README.md`](../../apps/tonwerk/engine/README.md).

## When something is wrong

| Symptom | Cause |
| --- | --- |
| `/` shows plain text naming a build command | `apps/tonwerk/ui/dist` is missing. `bun run tonwerk:build`. |
| Back at the token screen, with a reason | The engine restarted and minted a new token, or the launch link was already used. Start Tonwerk again. |
| The app window shows *Engine startet nicht* | The engine exited before its handshake. Its last lines are in the window; the usual cause is a missing install (above). |
| The render button is disabled | The scene declares no variant, or a run is already going. |
| **Automatisch prüfen** is disabled | There is no master yet — render first. |
| The editor is read-only and reports drift | The stored document does not parse against the current Scene contract. A lenient read has already lost what it did not recognise, so writing it back would delete a field; the engine has moved ahead of the committed schema. |
| `doctor` exits non-zero | `ffmpeg` or `ffprobe` is missing from the PATH. A missing runtime or model is reported without failing. |

## What Tonwerk deliberately does not do

It never records a person's voice in the browser (a re-encode would silently break the consent
document's binding to exact bytes), never deletes a scene project with history (archiving hides
one), never signs audio on the page
that produced it, and never computes a consent verdict itself — it prints the rules and lets the
engine rule.

## Further

- [`../../apps/tonwerk/ui/DESIGN.md`](../../apps/tonwerk/ui/DESIGN.md) — the visual language, and why the
  app spends colour on exactly one distinction.
- [ADR 0016](../adrs/0016-lessons-are-tasks-and-a-cast-carries-them.md) — the recurring cast:
  a character is content, a voice is casting.
- [`../authoring/product-protection.md`](../authoring/product-protection.md) — the consent and
  licensing policy behind cloned voices and imported sound.
- [`../../apps/tonwerk/engine/README.md`](../../apps/tonwerk/engine/README.md) — the engine:
  synthesis, DSP, model locks and the corpus migrations.
