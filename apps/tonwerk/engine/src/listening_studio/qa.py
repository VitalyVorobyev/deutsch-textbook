"""Transcript QA: what counts as a take the machine may pass on to a human.

The thresholds live in `check_units` and nothing else may restate them; `graph.scene_qa` is the
caller. `transcribe` is the pinned local ASR the scene QA, the wave runner and a voice
registration's best-effort reference transcript all use.
"""

from __future__ import annotations

from pathlib import Path
from typing import Callable, Mapping, Sequence

from .domain import LineQA, QAReport, WindowQA, normalized_words, word_error_rate
from .generative.locks import locked_snapshot

#: A line may mishear this fraction of its words, or one word, whichever is more forgiving. The
#: "or one word" clause is what keeps a four-word greeting from failing on a single article.
LINE_WER_LIMIT = 0.12

#: The whole recording is held tighter than any line in it: errors that are individually
#: acceptable are not acceptable everywhere at once.
FULL_WER_LIMIT = 0.08

#: Words whose absence changes the meaning of the answer rather than the fluency of the reading.
#: Negation and numbers, plus whatever the brief declared as its own vocabulary.
ALWAYS_PROTECTED = {"nicht", "nichts", "nie", "kein", "keine", "keinen"}

#: What one window of the finished file gave: the transcript, and where the window starts and ends.
Window = tuple[str, int, int]


def words_only_left_out(expected: str, heard: str) -> bool:
    """Whether `heard` is `expected` with words missing: nothing added, changed or reordered."""

    rest = iter(normalized_words(expected))
    return all(word in rest for word in normalized_words(heard))


def closest_text(texts: Sequence[str], heard: str) -> str:
    """The one of `texts` that `heard` differs from least; the earlier one on a tie."""

    return min(texts, key=lambda text: word_error_rate(text, heard))


def check_line(unit_id: str, want: str, actual: str, protected: set[str]) -> LineQA:
    """The threshold one line is held to."""

    wer = word_error_rate(want, actual)
    actual_words = set(normalized_words(actual))
    # The word boundary is the ASR's guess here as in `word_error_rate`: a take said from
    # `so dass` came back `sodass`, and one said from `sodass` came back `so dass`. When the
    # two sequences are the same letters, no protected word can be missing from the speech.
    same_letters = "".join(normalized_words(want)) == "".join(normalized_words(actual))
    missing = sorted(
        word
        for word in protected
        if word in normalized_words(want) and word not in actual_words and not same_letters
    )
    passed = (
        bool(actual.strip())
        and (wer <= LINE_WER_LIMIT or len(normalized_words(want)) * wer <= 1)
        and not missing
    )
    return LineQA(
        line_id=unit_id,
        expected=want,
        transcript=actual,
        wer=wer,
        passed=passed,
        missing_protected=missing,
    )


def check_units(
    expected: Sequence[tuple[str, str]],
    transcripts: Mapping[str, str],
    *,
    shown: Mapping[str, str] | None = None,
    vocabulary: Sequence[str] = (),
    grammar_target: str | None = None,
    full_transcript: str | None = None,
    windows: Callable[[], Mapping[str, Window]] | None = None,
) -> QAReport:
    """Score one transcript per unit of speech, plus one for the whole recording.

    A "unit" is one utterance of a scene: its id and the text it was asked to say. `shown` gives
    the text the learner reads for the units whose synthesis was given a helper spelling of it.
    Whisper may write either, so such a unit is judged against the one its transcript is closer
    to: always one whole text, never a mixture, and under the same limits. A tie goes to the
    shown text, whose words are the ones the vocabulary and the grammar target name.

    Whisper sometimes returns only the first of two near-identical sentences for a whole file.
    So when every line has passed and the whole-file transcript is the script with words left
    out, `windows` is asked to hear the finished file again one line at a time, and the
    whole-file check passes only if every window passes. A word added or changed in the
    whole-file transcript fails without that second look.
    """

    units: list[tuple[str, tuple[str, ...]]] = []
    for unit_id, want in expected:
        display = (shown or {}).get(unit_id, want)
        units.append((unit_id, (want,) if display == want else (display, want)))

    def judge(unit_id: str, texts: tuple[str, ...], heard: str) -> LineQA:
        line = check_line(unit_id, closest_text(texts, heard), heard, protected)
        if len(texts) > 1:
            line.judged_against = "display" if line.expected == texts[0] else "synthesis"
        return line

    lines: list[LineQA] = []
    failures: list[str] = []
    #: Words said in some line whose take is not letter-identical to its script; only those can
    #: be missing from the whole recording.
    in_differing_lines: set[str] = set()
    protected = {word.casefold() for phrase in vocabulary for word in normalized_words(phrase)}
    if grammar_target:
        protected.update(normalized_words(grammar_target))
    for unit_id, texts in units:
        actual = transcripts.get(unit_id, "")
        line = judge(unit_id, texts, actual)
        if "".join(normalized_words(line.expected)) != "".join(normalized_words(actual)):
            in_differing_lines.update(word for text in texts for word in normalized_words(text))
        if not line.passed:
            failures.append(f"{unit_id}: transcription mismatch")
        lines.append(line)
    protected.update(
        word
        for _, texts in units
        for text in texts
        for word in normalized_words(text)
        if word.isdigit() or word in ALWAYS_PROTECTED
    )
    # Only a caller with no whole-file pass gets the lines joined; a pass that heard nothing
    # gives an empty transcript.
    actual_full = (
        full_transcript
        if full_transcript is not None
        else " ".join(transcripts.get(unit_id, "") for unit_id, _ in expected)
    )
    # The whole file is a transcription of its own and may write a helped line the other way than
    # the line's slice did, so each such line is chosen again, with the rest of the script fixed.
    script = [line.expected for line in lines]
    for index, (_, texts) in enumerate(units):
        if len(texts) > 1:
            whole = [" ".join([*script[:index], text, *script[index + 1 :]]) for text in texts]
            script[index] = texts[whole.index(closest_text(whole, actual_full))]
    expected_full = " ".join(script)
    full_wer = word_error_rate(expected_full, actual_full)
    if full_wer > FULL_WER_LIMIT:
        failures.append(f"full WER {full_wer:.1%} exceeds {FULL_WER_LIMIT:.0%}")
    expected_words = set(normalized_words(expected_full))
    missing_full = sorted(
        {word for word in protected if word in expected_words and word in in_differing_lines}
        - set(normalized_words(actual_full))
    )
    if missing_full:
        failures.append("full audio is missing protected tokens: " + ", ".join(missing_full))
    warnings: list[str] = []
    windowed: list[WindowQA] | None = None
    if (
        failures
        and windows is not None
        and lines
        and all(line.passed for line in lines)
        and words_only_left_out(expected_full, actual_full)
    ):
        heard = windows()
        windowed = []
        for unit_id, texts in units:
            transcript, start_ms, end_ms = heard.get(unit_id, ("", 0, 0))
            # `protected` now also holds the numbers and negations the whole-file check guards.
            line = judge(unit_id, texts, transcript)
            windowed.append(WindowQA(**line.model_dump(), start_ms=start_ms, end_ms=end_ms))
        unheard = [window.line_id for window in windowed if not window.passed]
        if unheard:
            failures += [f"{unit_id}: not heard in the finished file" for unit_id in unheard]
        else:
            warnings.append(
                "the whole-file transcript left words out "
                f"({'; '.join(failures)}); every line was heard again in the finished file"
            )
            failures = []
    return QAReport(
        full_transcript=actual_full,
        full_wer=full_wer,
        lines=lines,
        failures=failures,
        warnings=warnings,
        passed=not failures,
        windowed=windowed,
    )



def transcribe(path: Path) -> str:
    """One file through the pinned MLX Whisper checkout. Raises RuntimeError when it is absent."""

    try:
        import mlx_whisper
    except ImportError as exc:
        raise RuntimeError("Install the pinned MLX Whisper adapter before running QA") from exc
    model_path = locked_snapshot(
        "mlx-community/whisper-large-v3-turbo",
        "a4aaeec0636e6fef84abdcbe3544cb2bf7e9f6fb",
    )
    # `condition_on_previous_text=False` is the guard against Whisper's long-form repetition
    # loop. Takes have transcribed their whole script correctly and then degenerated — "ist mir
    # klar, ist mir klar, ist mir klar…" for hundreds of characters — which scored full WER 1.6 to
    # 1.9 while every individual line passed at 0.00. That signature is unmistakable: the speech
    # is fine and the decoder is feeding its own output back to itself. Conditioning on previous
    # text buys fluency across segment boundaries, which is worth nothing here — the comparison
    # is against a script we already have, word by word.
    result = mlx_whisper.transcribe(
        str(path),
        path_or_hf_repo=model_path,
        language="de",
        condition_on_previous_text=False,
    )
    return str(result["text"]).strip()
