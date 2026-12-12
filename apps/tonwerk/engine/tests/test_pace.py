"""Pace measurement: syllables, stretches and the two rates, on word times stated in full."""

from __future__ import annotations

import pytest

from listening_studio.cues import Word
from listening_studio.pace import (
    MIN_STRETCH_SYLLABLES,
    PAUSE_MIN_MS,
    STRETCH_BREAK_MS,
    count_syllables,
    stretches,
    summarize,
)


@pytest.mark.parametrize(
    ("word", "expected"),
    [
        ("ja", 1),
        ("Zeit", 1),  # ei
        ("Haus", 1),  # au
        ("Freunde", 2),  # eu + e
        ("Häuser", 2),  # äu + e
        ("Familie", 3),  # ie merged: the heuristic's known undercount
        ("wieder", 2),
        ("Bahnhof", 2),
        ("Entschuldigung", 4),
        ("Idee", 3),
        ("vierzehn.", 2),
        ("14", 2),  # Whisper writes "vierzehn" as digits
        ("20", 2),
        ("21", 4),  # einundzwanzig
        ("100", 2),
        ("Grad,", 1),
        ("Straße", 2),
    ],
)
def test_syllables(word: str, expected: int) -> None:
    assert count_syllables(word) == expected


def words(*rows: tuple[str, int, int]) -> list[Word]:
    return [Word(text, start, end) for text, start, end in rows]


# Six words of two syllables each ("Guten", "Morgen" ...), 400 ms each, with these gaps.
def line(start: int, gaps: list[int]) -> list[Word]:
    out: list[Word] = []
    cursor = start
    for index, text in enumerate(["Guten", "Morgen", "Wasser", "Kaffee", "Kuchen", "Bitte"]):
        out.append(Word(text, cursor, cursor + 400))
        cursor += 400 + (gaps[index] if index < len(gaps) else 0)
    return out


def test_a_long_silence_ends_a_stretch() -> None:
    first = line(0, [50] * 5)
    second = line(first[-1].end_ms + STRETCH_BREAK_MS, [50] * 5)
    found = stretches(first + second)
    assert [len(s.words) for s in found] == [6, 6]


def test_short_gaps_are_voiced_and_pauses_are_not() -> None:
    # Gaps: 50 (voiced), 500 (pause), 50, 50, 50. Six words, 12 syllables... Kaffee has 3: 13.
    stretch = stretches(line(0, [50, 500, 50, 50, 50]))[0]
    assert stretch.syllables == 13
    assert stretch.span_ms == 6 * 400 + 50 + 500 + 150
    assert stretch.voiced_ms == 6 * 400 + 200
    assert stretch.pauses_ms == [500]
    assert 500 >= PAUSE_MIN_MS > 50


def test_the_two_rates_differ_by_the_pauses(monkeypatch: pytest.MonkeyPatch) -> None:
    # The fixture is 13 syllables: below the real floor, which is not what this test is about.
    monkeypatch.setattr("listening_studio.pace.MIN_STRETCH_SYLLABLES", 1)
    result = summarize([stretches(line(0, [50, 500, 50, 50, 50]))])
    assert result["syllables"] == 13
    assert result["articulation_sps"] == round(13 / 2.6, 2)
    assert result["speech_sps"] == round(13 / 3.1, 2)
    assert result["articulation_wpm"] == round(6 * 60 / 2.6)
    assert result["pauses"] == 1
    assert result["median_pause_ms"] == 500
    assert result["speech_share"] == round(2.6 / 3.1, 3)
    assert result["stretches"] == 1


def test_a_stretch_too_short_to_carry_a_rate_is_left_out() -> None:
    short = stretches(words(("Bitte", 0, 400), ("schön", 400, 800)))
    assert short[0].syllables < MIN_STRETCH_SYLLABLES
    assert summarize([short])["stretches"] == 0
    assert summarize([short])["articulation_sps"] is None
