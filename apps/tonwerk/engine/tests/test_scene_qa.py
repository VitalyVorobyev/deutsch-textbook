"""Automatic QA over a rendered scene, with the transcriber injected.

Whisper here is MLX and macOS-local, so every test below hands `scene_qa` a `transcribe_fn` and
none of them imports an ML runtime. What is being checked is the *shape* of the judgement — which
slices are cut, which thresholds apply, and that a skipped speaker check says so — not Whisper.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from listening_studio.domain import QAReport
from listening_studio.graph.nodes import QA_RATE
from listening_studio.graph.scene_qa import WEIGHTS_MISSING, scene_qa
from listening_studio.qa import check_units
from listening_studio.scene.model import SceneBrief, Utterance
from test_graph_render import cafe_scene, render, tone_in_store


@pytest.fixture
def rendered(tmp_path: Path):  # type: ignore[no-untyped-def]
    scene = cafe_scene(tone_in_store(tmp_path))
    return scene, render(scene, tmp_path)


def perfect(scene):  # type: ignore[no-untyped-def]
    """A transcriber that hears exactly what the script says, keyed on the slice's filename."""

    spoken = {utterance.id: utterance.spoken_text() for utterance in scene.script}

    def transcribe(path: Path) -> str:
        if path.name == "qa.wav":
            return " ".join(spoken[utterance.id] for utterance in scene.script)
        return spoken[path.stem]

    return transcribe


def test_a_clean_take_passes_and_reports_every_utterance(rendered) -> None:  # type: ignore[no-untyped-def]
    scene, result = rendered
    report = scene_qa(
        scene, result.directory, transcribe_fn=perfect(scene), speaker_qa=False
    )
    assert report["passed"] is True
    assert report["scene_sha256"] == scene.sha256()
    assert [row["line_id"] for row in report["transcripts"]["lines"]] == [
        "line-1", "line-2", "line-3"
    ]
    assert report["transcripts"]["full_wer"] == 0.0


def test_the_slices_come_out_of_the_mix_at_the_qa_format(rendered) -> None:  # type: ignore[no-untyped-def]
    """Per-utterance evidence is cut from `qa.wav`, because the mix is what a learner hears.

    Checking each take on its own would pass a bed that buries a word — the take is clean and the
    scene is not.
    """

    scene, result = rendered
    seen: list[tuple[int, int, int]] = []

    def transcribe(path: Path) -> str:
        info = sf.info(str(path))
        seen.append((info.samplerate, info.channels, round(info.duration * 1000)))
        if path.name == "qa.wav":
            return " ".join(utterance.spoken_text() for utterance in scene.script)
        return scene.utterance(path.stem).spoken_text()

    scene_qa(scene, result.directory, transcribe_fn=transcribe, speaker_qa=False)
    slices = seen[: len(scene.script)]
    assert all(rate == QA_RATE and channels == 1 for rate, channels, _ in slices)
    expected = [row.end_ms - row.start_ms for row in result.timing]
    assert all(abs(cut - want) <= 2 for (_, _, cut), want in zip(slices, expected))


def test_a_missing_protected_word_fails_the_take(rendered) -> None:  # type: ignore[no-untyped-def]
    """`Kaffee` is in the brief's vocabulary, so losing it is a failure and not a WER rounding."""

    scene, result = rendered
    spoken = {utterance.id: utterance.spoken_text() for utterance in scene.script}
    spoken["line-1"] = "Guten Tag, ich hätte gern einen Tee."

    def transcribe(path: Path) -> str:
        if path.name == "qa.wav":
            return " ".join(spoken[utterance.id] for utterance in scene.script)
        return spoken[path.stem]

    report = scene_qa(scene, result.directory, transcribe_fn=transcribe, speaker_qa=False)
    assert report["passed"] is False
    line = next(row for row in report["transcripts"]["lines"] if row["line_id"] == "line-1")
    assert line["missing_protected"] == ["kaffee"]


# -- the second look at the finished file ---------------------------------------


def hearing(scene, whole):  # type: ignore[no-untyped-def]
    """A transcriber whose whole-file transcript is `whole`. A line slice or a window that holds
    sound gives its line; a silent one gives nothing. `heard` records the files it was given."""

    spoken = {utterance.id: utterance.spoken_text() for utterance in scene.script}
    heard: list[str] = []

    def transcribe(path: Path) -> str:
        heard.append(path.name)
        if path.name == "qa.wav":
            return whole
        samples, _ = sf.read(str(path))
        return spoken[path.stem.removeprefix("window-")] if np.abs(samples).max() > 1e-3 else ""

    return transcribe, heard


def without(scene, unit_id: str) -> str:  # type: ignore[no-untyped-def]
    return " ".join(u.spoken_text() for u in scene.script if u.id != unit_id)


def test_a_sentence_the_whole_file_pass_drops_is_looked_for_line_by_line(rendered) -> None:  # type: ignore[no-untyped-def]
    scene, result = rendered
    transcribe, _ = hearing(scene, without(scene, "line-2"))
    report = scene_qa(scene, result.directory, transcribe_fn=transcribe, speaker_qa=False)
    transcripts = report["transcripts"]
    assert report["passed"] is True and transcripts["failures"] == []
    assert transcripts["full_wer"] > 0.08, "the whole-file figure stays as it was measured"
    assert "heard again in the finished file" in transcripts["warnings"][0]
    windows = transcripts["windowed"]
    assert [row["line_id"] for row in windows] == ["line-1", "line-2", "line-3"]
    assert [row["transcript"] for row in windows] == [u.spoken_text() for u in scene.script]
    cues = result.timing
    for index, window in enumerate(windows):
        assert window["start_ms"] <= cues[index].start_ms
        assert window["end_ms"] >= cues[index].end_ms
        assert index == 0 or window["start_ms"] >= cues[index - 1].end_ms
        assert index == 2 or window["end_ms"] <= cues[index + 1].start_ms


def test_a_line_that_is_silent_in_the_finished_file_fails(rendered) -> None:  # type: ignore[no-untyped-def]
    """The line slices come out of `qa.wav` and pass; only the finished file has lost the line."""

    scene, result = rendered
    finished = result.directory / "publish.mp3"
    row = result.timing[1]
    muted = result.directory / "muted.mp3"
    span = f"between(t,{(row.start_ms - 400) / 1000},{(row.end_ms + 400) / 1000})"
    mute = f"volume=0:enable='{span}'"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(finished), "-af", mute, str(muted)], check=True
    )
    muted.replace(finished)
    transcribe, _ = hearing(scene, without(scene, "line-2"))
    report = scene_qa(scene, result.directory, transcribe_fn=transcribe, speaker_qa=False)
    assert report["passed"] is False
    assert all(line["passed"] for line in report["transcripts"]["lines"])
    assert "line-2: not heard in the finished file" in report["transcripts"]["failures"]
    assert [row["passed"] for row in report["transcripts"]["windowed"]] == [True, False, True]


@pytest.mark.parametrize("wrong", ["changed", "added"])
def test_a_changed_or_added_word_fails_without_a_second_look(rendered, wrong: str) -> None:  # type: ignore[no-untyped-def]
    scene, result = rendered
    words = " ".join(u.spoken_text() for u in scene.script).split()
    if wrong == "changed":
        words[-3:] = ["ganz", "andere", "Wörter"]
    else:
        words += ["und", "noch", "viel", "mehr"]
    transcribe, heard = hearing(scene, " ".join(words))
    report = scene_qa(scene, result.directory, transcribe_fn=transcribe, speaker_qa=False)
    assert report["passed"] is False
    assert "windowed" not in report["transcripts"]
    assert not any(name.startswith("window-") for name in heard)


def test_without_a_finished_file_the_whole_file_pass_decides(rendered) -> None:  # type: ignore[no-untyped-def]
    scene, result = rendered
    (result.directory / "publish.mp3").unlink()
    transcribe, _ = hearing(scene, without(scene, "line-2"))
    report = scene_qa(scene, result.directory, transcribe_fn=transcribe, speaker_qa=False)
    assert report["passed"] is False and "windowed" not in report["transcripts"]


def test_an_empty_whole_file_transcript_is_not_replaced_by_the_lines(rendered) -> None:  # type: ignore[no-untyped-def]
    """Hearing nothing in the whole file is every word left out, not a transcript never made."""

    alone = check_units([("a", "Guten Tag")], {"a": "Guten Tag"}, full_transcript="")
    assert alone.passed is False and alone.full_transcript == ""

    scene, result = rendered
    transcribe, _ = hearing(scene, "")
    report = scene_qa(scene, result.directory, transcribe_fn=transcribe, speaker_qa=False)
    assert report["passed"] is True
    assert [row["passed"] for row in report["transcripts"]["windowed"]] == [True, True, True]


def test_a_number_dropped_from_a_window_fails_the_second_look() -> None:
    """One word short of a long line passes the line threshold; a number is still not optional."""

    want = "Wir treffen uns morgen früh um 9 Uhr am alten Bahnhof in der Stadt."
    short = want.replace(" 9", "")
    report = check_units(
        [("a", want)],
        {"a": want},
        full_transcript="Wir treffen uns morgen früh.",
        windows=lambda: {"a": (short, 0, 1)},
    )
    assert report.passed is False and report.windowed is not None
    assert report.windowed[0].missing_protected == ["9"]


# -- a helper spelling given only to the synthesis -------------------------------

SHOWN = "Die roten sollen sie umfahren, und die gelben sollen sie umfahren."
HELPER = "Die roten sollen sie umfaahren, und die gelben sollen sie úmfahren."


def helped(tmp_path: Path, shown: str = SHOWN, helper: str = HELPER, vocabulary=("umfahren",)):  # type: ignore[no-untyped-def]
    """The café scene with `line-1` shown as one text and synthesised from another."""

    reference = tone_in_store(tmp_path)
    plain = cafe_scene(reference)
    scene = cafe_scene(
        reference,
        script=[
            Utterance(id="line-1", role="Mara", display_text=shown, synthesis_text=helper),
            *plain.script[1:],
        ],
        brief=SceneBrief(level="A2", scenario="s", topic="t", vocabulary=list(vocabulary)),
    )
    return scene, render(scene, tmp_path)


def judged(scene, result, line_1: str, whole: str | None = None, window: str | None = None, **others: str):  # type: ignore[no-untyped-def]
    """The QA report when `line-1` is heard as `line_1`, in its slice, the whole file and its
    window alike unless `whole` replaces the whole transcript or `window` that line's window."""

    heard = {u.id: u.display_text for u in scene.script} | {"line-1": line_1}
    heard |= {key.replace("_", "-"): text for key, text in others.items()}

    def transcribe(path: Path) -> str:
        if path.name == "qa.wav":
            return " ".join(heard.values()) if whole is None else whole
        if path.name == "window-line-1.wav" and window is not None:
            return window
        return heard[path.stem.removeprefix("window-")]

    return scene_qa(scene, result.directory, transcribe_fn=transcribe, speaker_qa=False)


def test_a_helped_line_heard_as_the_shown_text_passes(tmp_path: Path) -> None:
    """The helper worked: Whisper wrote the real words, not the spelling that produced them."""

    report = judged(*helped(tmp_path), SHOWN)
    assert report["passed"] is True, report["transcripts"]["failures"]
    assert report["transcripts"]["full_wer"] == 0.0
    line = report["transcripts"]["lines"][0]
    assert (line["wer"], line["expected"], line["judged_against"]) == (0.0, SHOWN, "display")


@pytest.mark.parametrize(
    ("shown", "helper", "heard"),
    [
        (SHOWN, HELPER, HELPER),
        ("Das macht 5 €/kg.", "Das macht fünf Euro pro Kilo.", "Das macht 5 Euro pro Kilo."),
    ],
)
def test_a_helped_line_heard_as_the_synthesis_text_passes(
    tmp_path: Path, shown: str, helper: str, heard: str
) -> None:
    report = judged(*helped(tmp_path, shown, helper), heard)
    assert report["passed"] is True, report["transcripts"]["failures"]
    assert report["transcripts"]["full_wer"] == 0.0
    line = report["transcripts"]["lines"][0]
    assert (line["wer"], line["expected"], line["judged_against"]) == (0.0, helper, "synthesis")


@pytest.mark.parametrize(
    "heard",
    [
        "Die gelben sollen sie umfahren, und die roten sollen sie umfahren.",
        "Die roten sollen sie überfahren, und die gelben sollen sie überfahren.",
        "Die roten sollen sie umfahren, und die gelben.",
        "",
    ],
)
def test_a_helped_line_with_wrong_or_missing_words_fails(tmp_path: Path, heard: str) -> None:
    report = judged(*helped(tmp_path), heard)
    assert report["passed"] is False
    assert report["transcripts"]["lines"][0]["passed"] is False


def test_a_transcript_equally_far_from_both_texts_is_held_to_the_shown_one(tmp_path: Path) -> None:
    """Only the shown text holds the protected word, so only it can report the word as missing."""

    rendered = helped(tmp_path, "Wir umfahren die Stadt.", "Wir umfaahren die Stadt.")
    line = judged(*rendered, "Wir umfallen die Stadt.")["transcripts"]["lines"][0]
    assert line["passed"] is False and line["missing_protected"] == ["umfahren"]


def test_a_line_without_a_helper_is_judged_as_before(tmp_path: Path) -> None:
    rendered = helped(tmp_path)
    plain = judged(*rendered, SHOWN)["transcripts"]["lines"][1]
    assert set(plain) == {
        "line_id", "expected", "transcript", "wer", "passed", "missing_protected"
    }
    report = judged(*rendered, SHOWN, line_2="Gern. Mit Zucker und Sahne?")
    assert report["passed"] is False
    assert [row["passed"] for row in report["transcripts"]["lines"]] == [True, False, True]


@pytest.mark.parametrize(("line", "whole"), [(HELPER, SHOWN), (SHOWN, HELPER)])
def test_the_whole_file_may_spell_a_helped_line_the_other_way(
    tmp_path: Path, line: str, whole: str
) -> None:
    """The slice and the whole file are two passes, and each may write either text."""

    scene, result = helped(tmp_path)
    rest = " ".join(u.display_text for u in scene.script[1:])
    report = judged(scene, result, line, whole=f"{whole} {rest}")
    assert report["passed"] is True, report["transcripts"]["failures"]
    assert report["transcripts"]["full_wer"] == 0.0
    # Neither text says this, so the whole file fails although every slice was right.
    wrong = whole.replace("roten", "blauen").replace("gelben", "grünen")
    report = judged(scene, result, line, whole=f"{wrong} {rest}")
    assert report["passed"] is False
    assert all(row["passed"] for row in report["transcripts"]["lines"])


def test_the_second_look_judges_a_helped_line_against_either_text(tmp_path: Path) -> None:
    scene, result = helped(tmp_path)
    short = f"{SHOWN} {scene.script[1].display_text}"
    report = judged(scene, result, HELPER, whole=short, window=SHOWN)
    assert report["passed"] is True, report["transcripts"]["failures"]
    window = report["transcripts"]["windowed"][0]
    assert (window["expected"], window["judged_against"]) == (SHOWN, "display")
    wrong = "Die roten sollen sie überfahren, und die gelben sollen sie überfahren."
    report = judged(scene, result, HELPER, whole=short, window=wrong)
    assert report["passed"] is False
    assert "line-1: not heard in the finished file" in report["transcripts"]["failures"]


def test_a_stored_report_without_the_judged_text_still_loads() -> None:
    line = {"line_id": "a", "expected": "Ja.", "transcript": "Ja.", "wer": 0.0, "passed": True}
    stored = {"full_transcript": "Ja.", "full_wer": 0.0, "lines": [line], "failures": [],
              "warnings": [], "passed": True}
    assert QAReport.model_validate(stored).lines[0].judged_against is None


def test_the_soundscape_counts_beds_and_events_off_the_scene(rendered) -> None:  # type: ignore[no-untyped-def]
    scene, result = rendered
    report = scene_qa(
        scene, result.directory, transcribe_fn=perfect(scene), speaker_qa=False
    )
    soundscape = report["soundscape"]
    assert (soundscape["bed_count"], soundscape["event_count"]) == (1, 1)
    assert soundscape["continuous_ambience"] is True
    assert soundscape["configured_gain_min_db"] == -24.0
    assert soundscape["warnings"] == []


def test_a_scene_without_a_bed_warns_that_it_falls_silent(tmp_path: Path) -> None:
    reference = tone_in_store(tmp_path)
    timeline = [row for row in cafe_scene(reference).timeline if row.type != "ambience"]
    scene = cafe_scene(reference, timeline=timeline)
    result = render(scene, tmp_path)
    report = scene_qa(
        scene, result.directory, transcribe_fn=perfect(scene), speaker_qa=False
    )
    assert report["soundscape"]["bed_count"] == 0
    assert "falls silent" in report["soundscape"]["warnings"][0]


def test_a_skipped_speaker_check_says_so_rather_than_going_missing(
    rendered, monkeypatch: pytest.MonkeyPatch
) -> None:  # type: ignore[no-untyped-def]
    """An absent field would read exactly like a report that passed identity."""

    import listening_studio.graph.scene_qa as module

    scene, result = rendered
    monkeypatch.setattr(module, "weights_available", lambda: False)
    report = scene_qa(scene, result.directory, transcribe_fn=perfect(scene))
    assert report["speaker_qa"] == WEIGHTS_MISSING


def test_speaker_consistency_runs_against_the_slices_when_a_backend_is_given(
    rendered,
) -> None:  # type: ignore[no-untyped-def]
    """A stand-in embedder proves the wiring: one vector per role, read from the QA slices."""

    import numpy as np
    import numpy.typing as npt

    scene, result = rendered
    calls: list[int] = []

    class Backend:
        def embed(
            self, samples: npt.NDArray[np.float32], sample_rate: int
        ) -> npt.NDArray[np.float64]:
            calls.append(sample_rate)
            return np.asarray([1.0, 0.0, 0.0], dtype=np.float64)

    report = scene_qa(
        scene, result.directory, transcribe_fn=perfect(scene), embedding_backend=Backend()
    )
    identity = report["speaker_qa"]
    assert isinstance(identity, dict)
    assert [row["speaker"] for row in identity["characters"]] == ["Mara", "Jonas"]
    # WavLM refuses anything but 16 kHz, which is exactly why `qa.wav` is the QA derivative.
    assert set(calls) == {QA_RATE}


def test_qa_refuses_a_directory_that_holds_no_render(tmp_path: Path) -> None:
    scene = cafe_scene(tone_in_store(tmp_path))
    with pytest.raises(ValueError, match="render the scene before QA"):
        scene_qa(scene, tmp_path / "nowhere", transcribe_fn=perfect(scene))


# -- the shared threshold table ------------------------------------------------


def test_one_threshold_table_serves_both_pipelines() -> None:
    """`check_units` is what `check_transcripts` and `scene_qa` both call. Same evidence, once."""

    passing = check_units([("a", "Guten Tag")], {"a": "Guten Tag"})
    assert passing.passed is True
    failing = check_units([("a", "Guten Tag")], {"a": ""})
    assert failing.passed is False and failing.failures[0].startswith("a: ")


def test_a_single_word_slip_in_a_short_line_is_forgiven() -> None:
    """The "or one word" clause: a four-word greeting must not fail on one article."""

    report = check_units(
        [("a", "Mit Milch, bitte.")], {"a": "Mit Milch bitte dann"}
    )
    assert report.lines[0].passed is True


def test_a_bed_the_learner_cannot_hear_fails_the_scene(tmp_path: Path) -> None:
    """The scene asks for a room and the mix carries none: the published announcements' defect,
    passed by a check that measured the chime in the lead-in and called it the bed."""

    import numpy as np

    from listening_studio.graph.assets import AssetStore
    from listening_studio.scene.model import AmbienceEntry, AssetRef

    raw = tmp_path / "silent-bed.wav"
    sf.write(str(raw), np.zeros(4 * 16_000), 16_000, subtype="PCM_16")
    silent = AssetStore(tmp_path).put(raw, {"kind": "test-fixture", "note": "silent bed"})
    reference = tone_in_store(tmp_path)
    timeline = [row for row in cafe_scene(reference).timeline if row.type != "ambience"]
    timeline.append(AmbienceEntry(sound=AssetRef(ref=silent), gain_db=-24.0))
    scene = cafe_scene(reference, timeline=timeline)
    result = render(scene, tmp_path)
    report = scene_qa(scene, result.directory, transcribe_fn=perfect(scene), speaker_qa=False)
    assert report["transcripts"]["passed"] is True
    assert report["passed"] is False
    (bed,) = report["soundscape"]["beds"]
    assert bed["missing"] is True and bed["entry_id"] == "ambience-1"
    assert "missing from the mix" in report["soundscape"]["warnings"][0]


def test_a_heard_bed_is_measured_and_passes(rendered) -> None:  # type: ignore[no-untyped-def]
    scene, result = rendered
    report = scene_qa(scene, result.directory, transcribe_fn=perfect(scene), speaker_qa=False)
    (bed,) = report["soundscape"]["beds"]
    assert bed["missing"] is False and bed["measured_rms_dbfs"] is not None
