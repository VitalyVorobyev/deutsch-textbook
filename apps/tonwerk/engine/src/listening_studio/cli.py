"""`atlas-listening`: the studio's command line.

`serve` starts the API Tonwerk talks to; `scene …` is every operation on a scene project (convert,
validate, store, render, QA, publish — `scene/cli.py`); `voices …` is the consented voice store;
`sources …` imports reviewed Freesound originals; `models …` lists and fetches the pinned weights;
`generate-character-demos` makes the roster's audition takes; `evaluate …` compares candidate
voice checkpoints outside the production path (`evaluation.py`); `measure-cues` times the turns of
recordings published before scenes (`cues.py`); `doctor` checks the toolchain.
"""

from __future__ import annotations

import json
import os
import socket
import sys
import threading
import webbrowser
from pathlib import Path
from typing import Any, cast

import typer
import uvicorn
from huggingface_hub import snapshot_download

from .adoption import adopt_designed
from .catalogs import load_character_catalog
from .doctor import doctor_report
from .dsp.audio import conform
from .generative.fake import FakeSpeech
from .generative.gateway import CloningSpeechGenerator, SpeechRequest, SpeechGenerator
from .generative.locks import model_lock, set_models_root
from .generative.registry import CLONING_ENGINES, engine_for
from .graph.assets import sha256_file
from .qa import transcribe
from .scene.cli import app as scene_app, emit_text, json_verb
from .sources import import_source, list_sources
from .storage import Store
from .web import TONWERK_DIST, app as web_app

app = typer.Typer(no_args_is_help=True)
models = typer.Typer()
sources = typer.Typer()
#: Consented voice references. Every verb mirrors a route of `/api/voices`, and that parity is the
#: point rather than a convenience: an agent working this repository has a shell and not a browser,
#: and a capability reachable only through the workbench is a capability half the operators of this
#: studio cannot use.
voices = typer.Typer()
app.add_typer(models, name="models")
app.add_typer(sources, name="sources")
app.add_typer(voices, name="voices")
#: Comparisons that never reach a scene, a render cache or a publish (`evaluation.py`).
evaluate = typer.Typer(no_args_is_help=True)
app.add_typer(evaluate, name="evaluate")
# Defined in `scene/cli.py` rather than here so the verbs stay reachable without the render stack
# this module imports at the top.
app.add_typer(scene_app, name="scene")
PACKAGE_ROOT = Path(__file__).resolve().parents[2]


def repo_root(repo: Path) -> Path:
    """Resolve `--repo` once, and make it the root `.models/` is looked for under.

    Every command that can reach a model takes the repository as an option already. Stating it
    here is what keeps the weights lookup from depending on where this package happens to sit.
    """

    resolved = repo.resolve()
    set_models_root(resolved)
    return resolved


def listening_socket(port: int) -> socket.socket:
    """A socket already listening on 127.0.0.1, so the port is known before anything is printed.

    `--port 0` asks the kernel for a free one. Listening here rather than inside uvicorn is what
    makes the handshake safe to act on at once: a connection that arrives before uvicorn's loop
    starts waits in the backlog instead of being refused.
    """

    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        sock.bind(("127.0.0.1", port))
    except OSError as error:
        sock.close()
        raise typer.BadParameter(
            f"127.0.0.1:{port} is taken ({error.strerror}); is an engine already running? "
            "`--port 0` picks a free port.",
            param_hint="--port",
        ) from error
    sock.listen(128)
    return sock


def go_offline() -> None:
    """No model download from inside a running engine, ever.

    Weights arrive only through `models fetch` and the install scripts, at pinned revisions. The
    environment variable reaches every library imported later and every subprocess; the constant
    is set as well because `huggingface_hub` read the variable when this module imported it.
    """

    import huggingface_hub.constants

    os.environ["HF_HUB_OFFLINE"] = "1"
    huggingface_hub.constants.HF_HUB_OFFLINE = True


def exit_on_stdin_eof(server: uvicorn.Server) -> None:
    """Stop when the process that started this engine goes away.

    The desktop shell holds the other end of stdin and never writes to it. However the shell ends
    — quit, crash, force-kill — the pipe closes, and the engine follows it instead of living on as
    an orphan holding the port and a gigabyte of model.
    """

    def watch() -> None:
        sys.stdin.buffer.read()
        server.should_exit = True

    threading.Thread(target=watch, name="stdin-eof", daemon=True).start()


@app.command()
def serve(
    repo: Path = typer.Option(Path.cwd()),
    port: int = typer.Option(8765, help="0 binds a free port."),
    no_browser: bool = typer.Option(False, "--no-browser", help="Do not open a browser tab."),
    handshake: bool = typer.Option(
        False,
        "--handshake",
        help="For a supervising shell: print one JSON line, log nothing else to stdout, open no "
        "browser, and stop when stdin closes.",
    ),
) -> None:
    go_offline()
    store = Store()
    api = web_app(store, repo_root(repo))
    sock = listening_socket(port)
    bound = int(sock.getsockname()[1])
    token = api.state.session_token
    base = f"http://127.0.0.1:{bound}/"
    server = uvicorn.Server(uvicorn.Config(api, access_log=not handshake))

    if handshake:
        # The only line on stdout, and the shell's whole contract with this process. The token
        # in it never touches a disk or an address bar: the shell hands it to its webview
        # in-process.
        print(json.dumps({"tonwerk": 1, "url": base, "port": bound, "token": token}), flush=True)
        exit_on_stdin_eof(server)
    else:
        launch = f"{base}#code={api.state.launch_code}"
        if no_browser:
            # The link works once. Whoever opens it first is signed in, and the copy left in
            # this scrollback is spent from then on.
            typer.echo(f"Tonwerk: {launch}  (valid once)")
        else:
            typer.echo(f"Tonwerk: {base}  (opened in your browser)")
        # The token itself, for an agent, a CLI, or a second tab. It is generated per run and
        # never written to disk, so this line is its only copy.
        typer.echo(f"API bearer token: {token}")
        typer.echo(f'  curl -H "Authorization: Bearer {token}" {base}api/registry')
        if not TONWERK_DIST.is_dir():
            typer.echo(
                "Tonwerk is not built; / answers a hint. Build it with: bun run tonwerk:build"
            )
        if not no_browser:
            webbrowser.open(launch)
    server.run(sockets=[sock])


@app.command("generate-character-demos")
def generate_character_demos(
    repo: Path = typer.Option(Path.cwd()), test_adapter: bool = False
) -> None:
    """Generate three local audition takes per roster character; never approve them.

    What `GET /api/characters/{id}/demos/{n}` serves to the Figuren view. The take is the
    character's catalog engine, voice, seed, style and pace on each of its comparison phrases,
    conformed to the 16 kHz mono format every audition is stored in. A designed voice's reference
    is resolved from app data here and handed to the engine, which never looks it up itself.
    """

    from .generative.designed import resolve_designed
    from .generative.registry import DESIGNED_ENGINES

    store = Store()
    catalog = load_character_catalog(repo_root(repo))
    try:
        designed = resolve_designed(
            store.root,
            [
                row.voice_profile.voice
                for row in catalog.characters
                if row.voice_profile.engine in DESIGNED_ENGINES
            ],
        )
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    engines: dict[str, SpeechGenerator] = {}
    for character in catalog.characters:
        target = store.root / "characters" / character.id
        target.mkdir(parents=True, exist_ok=True)
        hashes: list[str] = []
        profile = character.voice_profile
        if profile.engine not in engines:
            engines[profile.engine] = (
                FakeSpeech() if test_adapter else engine_for(profile.engine, designed=designed)
            )
        engine = engines[profile.engine]
        for index, phrase in enumerate(character.demo_phrases, 1):
            path = target / f"demo-{index}.wav"
            raw = path.with_name(path.name + ".model.wav")
            try:
                engine.generate(
                    SpeechRequest(
                        text=phrase,
                        voice=profile.voice,
                        language="German",
                        style=profile.style,
                        seed=profile.seed,
                    ),
                    raw,
                )
                conform(raw, path, profile.pace)
            finally:
                raw.unlink(missing_ok=True)
            hashes.append(sha256_file(path))
        (target / "manifest.json").write_text(
            json.dumps(
                {
                    "character_id": character.id,
                    "character_version": character.version,
                    "adapter_revision": engine.revision,
                    "phrases": character.demo_phrases,
                    "wav_sha256": hashes,
                    "status": "pending-human-review",
                },
                ensure_ascii=False,
                indent=2,
                sort_keys=True,
            )
            + "\n"
        )
        typer.echo(f"{character.id}: {len(hashes)} draft demos")


@voices.command("create")
@json_verb
def create_voice(
    voice_id: str,
    reference: Path = typer.Option(..., exists=True, help="The consented recording (WAV)."),
    consent: Path = typer.Option(..., exists=True, help="The consent document (JSON)."),
    ref_text: str | None = typer.Option(None, help="What is said in the reference recording."),
    x_vector_only: bool = typer.Option(False, help="Condition on the speaker embedding alone."),
    engine: str = typer.Option("qwen_tts_base"),
    repo: Path = typer.Option(Path.cwd()),
    json_output: bool = typer.Option(False, "--json"),
) -> None:
    """Register one consented voice reference. The recording is copied into app-data, never here.

    The same order the API uses, and for the same reason: consent is checked before a byte is
    written, the recording is bound to it by digest before an engine exists, and a row appears only
    once an engine has said it can speak in this voice. A refusal names the rule it failed.
    """

    from .api.voices import INSTALL_HINT
    from .generative.voices import (
        ConsentViolation,
        parse_consent,
        reference_path,
        store_reference,
        voice_row,
    )

    root = repo_root(repo)
    store = Store()
    if store.get_voice(voice_id) is not None:
        raise typer.BadParameter(f"voice reference {voice_id} already exists")
    if engine not in CLONING_ENGINES:
        raise typer.BadParameter(
            f"{engine} has no cloning capability; "
            f"engines that do: {', '.join(sorted(CLONING_ENGINES))}"
        )
    try:
        document = parse_consent(consent.read_text())
        reference_sha256, consent_sha256 = store_reference(
            store.root, reference.read_bytes(), document
        )
    except ConsentViolation as error:
        raise typer.BadParameter(str(error)) from error

    transcript = (ref_text or "").strip() or None
    if transcript is None and not x_vector_only:
        try:
            transcript = transcribe(reference_path(store.root, reference_sha256)).strip() or None
        except Exception:
            # Best effort. A missing local ASR is not a reason to refuse a consented recording;
            # the engine refuses to synthesize until a transcript arrives, and the editor can type
            # what was said, because they are the one who recorded it.
            transcript = None

    clone = cast(CloningSpeechGenerator, engine_for(engine))
    try:
        bound = clone.make_voice(
            voice_id=voice_id,
            reference=reference_path(store.root, reference_sha256),
            reference_sha256=reference_sha256,
            ref_text=transcript,
            consent_sha256=consent_sha256,
            x_vector_only=x_vector_only,
        )
    except RuntimeError as error:
        raise typer.BadParameter(f"{INSTALL_HINT} ({error})") from error

    row = store.create_voice(
        voice_id=voice_id,
        reference_sha256=reference_sha256,
        reference_text=transcript,
        subject_display_name=document.subject.display_name,
        scope=document.scope,
        consent_sha256=consent_sha256,
        guardian_consent=document.guardian_consent is not None
        and document.guardian_consent.confirmed,
        child_assent=document.child_assent is not None and document.child_assent.confirmed,
        retention=document.retention.policy,
        engine=bound.engine,
        model_revision=bound.model_revision,
        x_vector_only=x_vector_only,
    )
    record = voice_row(store.root, row)
    if json_output:
        emit_text(
            json.dumps(
                {"task": "voices.create", "voice": record},
                ensure_ascii=False,
                indent=2,
                sort_keys=True,
            )
        )
        return
    typer.echo(
        f"{voice_id}: {record['subject_display_name']} · {record['scope']} · "
        f"reference {reference_sha256[:12]} · consent {consent_sha256[:12]}"
    )
    if transcript is None and not x_vector_only:
        typer.echo(
            "No reference transcript. Synthesis is refused until one is set — "
            "the clone conditions on what is said in the recording."
        )
    del root


@voices.command("list")
@json_verb
def list_voices(json_output: bool = typer.Option(False, "--json")) -> None:
    """Every stored voice reference, revoked ones included."""

    from .api.voices import voices_json
    from .generative.voices import voice_row

    store = Store()
    if json_output:
        emit_text(voices_json(store, store.root))
        return
    rows = store.voice_references()
    if not rows:
        typer.echo("No voice references. `atlas-listening voices create` registers one.")
        return
    for row in rows:
        record = voice_row(store.root, row)
        state = f"revoked {row.revoked_at[:10]}" if row.revoked_at else str(record["scope"])
        typer.echo(
            f"{row.id}\t{row.subject_display_name}\t{state}\t"
            f"reference {'present' if record['reference_present'] else 'absent'}"
        )


@voices.command("demo")
@json_verb
def demo_voice(
    voice_id: str,
    repo: Path = typer.Option(Path.cwd()),
    json_output: bool = typer.Option(False, "--json"),
) -> None:
    """Synthesize the three roster audition phrases through one stored voice."""

    from .api.voices import demo_phrases
    from .generative.voices import clonable_of, demo_dir, reference_path

    root = repo_root(repo)
    store = Store()
    row = store.get_voice(voice_id)
    if row is None:
        raise typer.BadParameter(f"no voice reference {voice_id}")
    if row.revoked_at is not None:
        raise typer.BadParameter(
            f"voice reference {voice_id} was revoked on {row.revoked_at[:10]}; "
            "no further synthesis is made through it"
        )
    if not reference_path(store.root, row.reference_sha256).exists():
        raise typer.BadParameter(
            f"voice reference {voice_id} has no reference recording on this machine"
        )
    target = demo_dir(store.root, voice_id)
    target.mkdir(parents=True, exist_ok=True)
    phrases = demo_phrases(root)
    written: list[str] = []
    engine = engine_for(row.engine, {voice_id: clonable_of(store.root, row)})
    for index, phrase in enumerate(phrases, 1):
        path = target / f"demo-{index}.wav"
        engine.generate(
            SpeechRequest(
                text=phrase,
                voice=row.subject_display_name,
                language="German",
                seed=100,
                voice_ref=voice_id,
            ),
            path,
        )
        written.append(sha256_file(path))
    if json_output:
        emit_text(
            json.dumps(
                {
                    "task": "voices.demo",
                    "id": voice_id,
                    "phrases": phrases,
                    "wav_sha256": written,
                    "status": "pending-human-review",
                },
                ensure_ascii=False,
                indent=2,
                sort_keys=True,
            )
        )
        return
    typer.echo(f"{voice_id}: {len(written)} draft demos under {target}")


@voices.command("adopt-designed")
@json_verb
def adopt_designed_voices(
    run: str = typer.Argument(..., help="the evaluation run's directory name under evaluations/"),
    repo: Path = typer.Option(Path.cwd()),
    target: float | None = typer.Option(
        None,
        "--target-wps",
        help="words per second of voiced audio each character's clones are paced to; by default "
        "the median of the run's preset-0.6b takes, the production voice being replaced",
    ),
    json_output: bool = typer.Option(False, "--json"),
) -> None:
    """Make a voice evaluation's designed references the roster's voices.

    Copies each character's accepted reference from evaluations/<run>/ into app data
    (voices/designed/<sha256>.wav and .json, never the repository), and writes each character's
    catalog profile in data/listening-characters.yaml as a designed voice on qwen_tts_designed,
    bumping its version. The pace is the one that brings the design-clone-1.7b takes' median words
    per second to --target-wps (by default the run's preset-0.6b median), from the rate the run measured at the pace it used. Adopting the
    same run twice changes nothing.
    """

    root = repo_root(repo)
    store = Store()
    try:
        adopted = adopt_designed(store.root / "evaluations" / run, store.root, root, target=target)
    except (ValueError, FileNotFoundError) as error:
        raise typer.BadParameter(str(error)) from error
    if json_output:
        emit_text(
            json.dumps(
                {
                    "task": "voices.adopt-designed",
                    "run": run,
                    "target_words_per_second": target,
                    "voices": [row.__dict__ for row in adopted],
                },
                ensure_ascii=False,
                indent=2,
                sort_keys=True,
            )
        )
        return
    for row in adopted:
        typer.echo(
            f"{row.character}\tv{row.version}\tpace {row.pace:.2f}\t"
            f"{row.measured_words_per_second:.2f} w/s at {row.measured_at_pace:.2f}\t"
            f"{row.reference_sha256}"
            + ("" if row.catalog_changed or row.reference_written else "\tunchanged")
        )


@voices.command("revoke")
@json_verb
def revoke_voice(voice_id: str, json_output: bool = typer.Option(False, "--json")) -> None:
    """Withdraw consent: refuse future synthesis, delete the recording and the demos.

    Renders already produced keep their provenance — it is the record of what actually made those
    bytes. Retiring published artifacts is a scene republish or a removal, and it is a separate,
    deliberate act; see `docs/authoring/product-protection.md`.
    """

    from .generative.voices import revoke as revoke_reference

    store = Store()
    try:
        record = revoke_reference(store, store.root, voice_id)
    except KeyError as error:
        raise typer.BadParameter(f"no voice reference {voice_id}") from error
    if json_output:
        emit_text(
            json.dumps(
                {"task": "voices.revoke"} | record, ensure_ascii=False, indent=2, sort_keys=True
            )
        )
        return
    typer.echo(
        f"{voice_id}: revoked {str(record['revoked_at'])[:10]} · "
        f"reference deleted: {record['reference_deleted']} · demos deleted: {record['demos_deleted']}"
    )
    typer.echo(str(record["note"]))


@evaluate.command("voices")
def evaluate_voices(
    repo: Path = typer.Option(Path.cwd()),
    candidates: str = typer.Option(
        "preset-0.6b,preset-1.7b,design-clone-0.6b,design-clone-1.7b",
        help="comma-separated candidate ids (evaluation.CANDIDATES)",
    ),
    characters: str = typer.Option("", help="comma-separated roster ids; empty means all"),
    name: str = typer.Option("", help="the run's directory name; default voices-<UTC time>"),
    test_adapter: bool = typer.Option(False, help="arithmetic speech, no model; for a dry run"),
) -> None:
    """Speak the roster through each candidate, measure it, and write a blind listening page.

    The run lands in a new directory under the studio's `evaluations/` and never overwrites one;
    nothing it makes enters a scene, the render cache or a publish.
    """

    from datetime import UTC, datetime

    from .evaluation import QwenEvaluationBackend, load_designs, run_voice_evaluation
    from .speaker_qa import WavLMSpeakerEmbedder, weights_available

    root = repo_root(repo)
    go_offline()
    lock = cast(dict[str, dict[str, object]], model_lock(PACKAGE_ROOT / "models.lock.json")["models"])
    store = Store()
    run = name or "voices-" + datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    workspace = store.root / "evaluations" / run
    backend = _ArithmeticEvaluation() if test_adapter else QwenEvaluationBackend(lock)
    embedder = None if test_adapter or not weights_available() else WavLMSpeakerEmbedder()
    if embedder is None and not test_adapter:
        typer.echo("speaker QA weights are absent: the run has no identity scores", err=True)
    manifest = run_voice_evaluation(
        workspace=workspace,
        catalog=load_character_catalog(root),
        designs=load_designs(),
        lock=lock,
        candidates=[value for value in candidates.split(",") if value],
        characters=[value for value in characters.split(",") if value] or None,
        backend=backend,
        transcribe=(lambda path: "") if test_adapter else transcribe,
        embedder=embedder,
    )
    columns = (
        ("failed_generation", "gen✗", "{}"),
        ("failed_transcription", "asr✗", "{}"),
        ("wer_mean", "WER", "{:.3f}"),
        ("words_per_second_median", "w/s", "{:.2f}"),
        ("realtime_factor_median", "RTF", "{:.2f}"),
        ("within_character_min_median", "same", "{:.3f}"),
        ("different_character_max", "other", "{:.3f}"),
        ("reference_similarity_median", "ref", "{:.3f}"),
    )
    typer.echo("candidate".ljust(20) + "".join(label.rjust(8) for _, label, _ in columns))
    for candidate, row in manifest["summary"].items():
        cells = [
            "–" if row[field] is None else template.format(row[field])
            for field, _, template in columns
        ]
        typer.echo(candidate.ljust(20) + "".join(cell.rjust(8) for cell in cells))
    typer.echo(f"run: {workspace}")
    typer.echo(f"listen blind: {workspace / 'listen' / 'index.html'}")


@evaluate.command("reveal")
def evaluate_reveal(
    run: str = typer.Argument(..., help="the run's directory name under evaluations/"),
    choices: Path = typer.Option(..., exists=True, help="the choices.json the listening page saved"),
) -> None:
    """Unblind a listener's choices: wins and rejections per candidate, written to `reveal.json`."""

    from .evaluation import reveal

    workspace = Store().root / "evaluations" / run
    result = reveal(
        json.loads((workspace / "run.json").read_text()), json.loads(choices.read_text())
    )
    (workspace / "reveal.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    )
    typer.echo(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True))


class _ArithmeticEvaluation:
    """The evaluation backend of `--test-adapter`: `FakeSpeech` silence for every call."""

    def _write(self, text: str, target: Path) -> None:
        FakeSpeech().generate(
            SpeechRequest(text=text, voice="Vivian", language="German", seed=0), target
        )

    def preset(
        self, lock_key: str, text: str, speaker: str, style: str | None, seed: int, target: Path
    ) -> None:
        self._write(text, target)

    def design(self, text: str, instruct: str, seed: int, target: Path) -> None:
        self._write(text, target)

    def clone(
        self, lock_key: str, text: str, reference: Path, reference_text: str, seed: int, target: Path
    ) -> None:
        self._write(text, target)

    def release(self) -> None:
        return None


@app.command("measure-cues")
def measure_cues_command(
    ids: list[str] = typer.Argument(None, help="Listening ids; all without cues when omitted."),
    repo: Path = typer.Option(Path.cwd()),
    redo: bool = typer.Option(False, help="Measure again where cues are already written."),
) -> None:
    """Write measured turn cues into published listening records that have none.

    For recordings whose assembly kept no per-turn times. A scene publish writes its own cues from
    the render (`cue_source: render`); these are Whisper's word times aligned to the transcript
    (`cue_source: whisper-aligned`). A record whose turns cannot all be found is reported and left
    unchanged.
    """

    import yaml

    from .cues import measure_cues

    root = repo_root(repo)
    go_offline()
    wanted = set(ids or [])
    failed = 0
    for record in sorted((root / "content" / "listening").glob("*/*.yaml")):
        data = yaml.safe_load(record.read_text())
        if wanted and data["id"] not in wanted:
            continue
        if data.get("cues") and not redo:
            continue
        audio = record.with_suffix(".mp3")
        try:
            cues = measure_cues(audio, [turn["text"] for turn in data["transcript"]])
        except ValueError as exc:
            failed += 1
            typer.echo(f"{data['id']}: not written: {exc}", err=True)
            continue
        # The cue block is always the record's last two keys, so a redo replaces it by cutting there.
        text = record.read_text().split("\ncue_source:")[0].rstrip("\n") + "\n"
        block = "cue_source: whisper-aligned\ncues:\n" + "".join(
            f"- start_ms: {start}\n  end_ms: {end}\n" for start, end in cues
        )
        record.write_text(text + block)
        typer.echo(f"{data['id']}: {len(cues)} cues")
    if failed:
        raise typer.Exit(1)


@app.command("measure-pace")
@json_verb
def measure_pace_command(
    paths: list[Path] = typer.Argument(..., exists=True, help="Audio files or directories of them."),
    cache: Path | None = typer.Option(None, help="Directory that remembers each file's transcript."),
    json_output: bool = typer.Option(False, "--json"),
) -> None:
    """Speaking pace of recordings: articulation and speech rate, pauses, per file and pooled.

    Whisper's word times (`cues.heard_words`), cut into speech stretches at long silences
    (`pace.py`). Reads audio only; writes nothing but the optional transcript cache.
    """

    from .pace import measure_pace

    go_offline()
    report = measure_pace(paths, cache)
    if json_output:
        emit_text(json.dumps(report, indent=2, ensure_ascii=False))
        return
    rows: list[dict[str, Any]] = [*report["files"], {"file": "ALL", **report["aggregate"]}]
    for row in rows:
        typer.echo(
            f"{row['file']}: art {row['articulation_sps']} syl/s ({row['articulation_wpm']} wpm), "
            f"speech {row['speech_sps']} syl/s ({row['speech_wpm']} wpm), "
            f"{row['pauses']} pauses (median {row['median_pause_ms']} ms), "
            f"speech share {row['speech_share']}, {row['stretches']} stretches"
        )


@app.command()
def doctor(repo: Path = typer.Option(Path.cwd())) -> None:
    """The toolchain, the model runtimes and the pinned weights, each with the command that fixes it.

    Exits 1 only when a required check fails: without ffmpeg and ffprobe nothing renders, while a
    missing runtime or checkpoint stops only the stage that loads it.
    """

    repo_root(repo)
    report = doctor_report()
    typer.echo(json.dumps(report, indent=2, ensure_ascii=False))
    raise typer.Exit(0 if report["ok"] else 1)


@models.command("list")
def list_models() -> None:
    typer.echo(json.dumps(model_lock(PACKAGE_ROOT / "models.lock.json"), indent=2))


@models.command("fetch")
def fetch_models(name: str) -> None:
    locked = model_lock(PACKAGE_ROOT / "models.lock.json")["models"]
    if not isinstance(locked, dict) or name not in locked:
        raise typer.BadParameter(f"unknown model {name}")
    spec = locked[name]
    if not isinstance(spec, dict):
        raise typer.BadParameter(f"invalid lock entry {name}")
    patterns = spec.get("files")
    target = snapshot_download(
        repo_id=str(spec["id"]),
        revision=str(spec["revision"]),
        allow_patterns=[str(value) for value in patterns] if isinstance(patterns, list) else None,
    )
    typer.echo(f"Downloaded immutable {name}: {target}")


@sources.command("import")
def import_freesound(file: Path, metadata: Path = typer.Option(..., exists=True)) -> None:
    """Import one manually downloaded Freesound original; this never calls its API."""

    store = Store()
    source = import_source(file.resolve(), metadata.resolve(), store.root)
    typer.echo(
        f"Imported Freesound {source.sound_id}: {source.original_sha256} "
        f"({source.license}, {source.duration_seconds:.2f}s)"
    )


@sources.command("list")
def show_sources() -> None:
    store = Store()
    typer.echo(
        json.dumps(
            [source.model_dump(mode="json") for source in list_sources(store.root)],
            ensure_ascii=False,
            indent=2,
        )
    )
