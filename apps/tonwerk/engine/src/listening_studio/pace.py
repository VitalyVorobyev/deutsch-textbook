"""Speaking pace of a recording, measured from Whisper's word times.

Two rates, because they answer different questions:

* **Articulation rate** is syllables per second of *voiced* time: the words' own time, with a gap
  shorter than `PAUSE_MIN_MS` counted as part of the voiced run (breath and consonant closure, not
  a pause). It says how fast the speaker produces speech while speaking.
* **Speech rate** is syllables per second over a whole speech stretch, from its first word to its
  last, so the pauses a speaker takes *inside* it count. It is closer to what a listener has to keep
  up with.

An exam recording is not one stretch of speech: it holds instructions, jingles, a text played
twice and long answer pauses. A gap of `STRETCH_BREAK_MS` or more ends a stretch, so none of those
silences enters a rate, and a rate is reported as the distribution over stretches. A stretch with
fewer than `MIN_STRETCH_SYLLABLES` syllables (a one-line instruction, a stray word of music) is
left out of the distribution. What the measure cannot exclude is speech of a different kind that
sits inside a stretch: an instruction read by the examiner is a stretch like any other.

Syllables are counted on the transcribed words by `count_syllables`, a vowel-group heuristic, so
they are a property of what Whisper heard and not of a pronunciation lexicon.
"""

from __future__ import annotations

import hashlib
import json
import re
import statistics
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .cues import Word

#: A silence this long between two words is a pause, not part of the voiced run. Shorter gaps are
#: articulation (stop closures, breaths) and count as voiced time.
PAUSE_MIN_MS = 200

#: A silence this long ends a stretch: a turn change is well under it, an answer pause, a jingle
#: or the end of an exam part is well over it.
STRETCH_BREAK_MS = 2500

#: Stretches shorter than this are examiner instructions ("Sie hören jetzt den Text noch einmal", at most 12 syllables)
#: or fragments: too short to carry a rate, and read slower than the texts they introduce.
MIN_STRETCH_SYLLABLES = 30

# A diphthong is one nucleus, then any other vowel letter. "ie" is long i, one nucleus too.
_NUCLEUS = re.compile(r"ei|ai|au|eu|äu|ie|[aeiouyäöü]")
_LETTERS = re.compile(r"[a-zäöüß]+")


_DIGITS = re.compile(r"\d+")
#: Syllables of the spoken numerals: 0-9 ("null" ... "neun"), 10-19, and the tens.
_ONES = (1, 1, 1, 1, 1, 1, 1, 2, 1, 1)
_TEENS = (1, 1, 1, 2, 2, 2, 2, 2, 2, 2)
_TENS = (0, 0, 2, 2, 2, 2, 2, 2, 2, 2)


def _spoken_syllables(number: int) -> int:
    """Syllables of a cardinal read aloud, up to 9999 ("vierzehn" 2, "einundzwanzig" 5, "hundert" 2)."""

    if number < 10:
        return _ONES[number]
    if number < 20:
        return _TEENS[number - 10]
    if number < 100:
        tens, ones = divmod(number, 10)
        return _TENS[tens] + (_ONES[ones] + 1 if ones else 0)
    if number < 1000:
        hundreds, rest = divmod(number, 100)
        return (_ONES[hundreds] if hundreds > 1 else 0) + 2 + (_spoken_syllables(rest) if rest else 0)
    thousands, rest = divmod(number, 1000)
    return (_spoken_syllables(thousands) if thousands > 1 else 0) + 2 + (_spoken_syllables(rest) if rest else 0)


def count_syllables(word: str) -> int:
    """Syllables of one written German word: its vowel groups, a diphthong counted once.

    A heuristic and a documented one. It over-merges hiatus ("Familie", "Museum" lose one). A
    numeral, which Whisper writes in digits ("14" for "vierzehn"), is counted as the cardinal it
    is read as, up to 9999; a longer digit string counts two syllables per digit.
    """

    letters = sum(len(_NUCLEUS.findall(token)) for token in _LETTERS.findall(word.lower()))
    numerals = sum(
        _spoken_syllables(int(digits)) if len(digits) <= 4 else 2 * len(digits)
        for digits in _DIGITS.findall(word)
    )
    return letters + numerals


@dataclass(frozen=True)
class Stretch:
    """Words between two silences of `STRETCH_BREAK_MS` or more."""

    words: tuple[Word, ...]

    @property
    def span_ms(self) -> int:
        return self.words[-1].end_ms - self.words[0].start_ms

    @property
    def syllables(self) -> int:
        return sum(count_syllables(word.text) for word in self.words)

    @property
    def voiced_ms(self) -> int:
        """Word time plus the gaps too short to be pauses."""

        voiced = 0
        for word, following in zip(self.words, [*self.words[1:], None], strict=True):
            voiced += word.end_ms - word.start_ms
            if following is not None:
                gap = following.start_ms - word.end_ms
                if 0 < gap < PAUSE_MIN_MS:
                    voiced += gap
        return voiced

    @property
    def pauses_ms(self) -> list[int]:
        gaps = (b.start_ms - a.end_ms for a, b in zip(self.words, self.words[1:], strict=False))
        return [gap for gap in gaps if gap >= PAUSE_MIN_MS]


def stretches(words: Sequence[Word]) -> list[Stretch]:
    """Split time-ordered words at every silence of `STRETCH_BREAK_MS` or more."""

    runs: list[list[Word]] = []
    for word in words:
        if runs and word.start_ms - runs[-1][-1].end_ms < STRETCH_BREAK_MS:
            runs[-1].append(word)
        else:
            runs.append([word])
    return [Stretch(tuple(run)) for run in runs]


def _quantiles(values: Sequence[float]) -> dict[str, float | None]:
    if not values:
        return {"p25": None, "median": None, "p75": None}
    ordered = sorted(values)
    # Inclusive method: the quartiles of the data, not an extrapolation past it.
    p25, median, p75 = (
        statistics.quantiles(ordered, n=4, method="inclusive") if len(ordered) > 1 else [ordered[0]] * 3
    )
    return {"p25": round(p25, 2), "median": round(median, 2), "p75": round(p75, 2)}


def summarize(groups: Iterable[Sequence[Stretch]], duration_s: float | None = None) -> dict[str, Any]:
    """One summary over the kept stretches of one or more recordings.

    The per-stretch numbers describe the distribution; the pooled numbers (all syllables over all
    voiced time) weight a long stretch more and are the figure to quote for a whole file.
    """

    kept = [
        stretch
        for group in groups
        for stretch in group
        if stretch.syllables >= MIN_STRETCH_SYLLABLES
    ]
    syllables = sum(stretch.syllables for stretch in kept)
    words = sum(len(stretch.words) for stretch in kept)
    voiced_s = sum(stretch.voiced_ms for stretch in kept) / 1000
    span_s = sum(stretch.span_ms for stretch in kept) / 1000
    pauses = [pause for stretch in kept for pause in stretch.pauses_ms]
    articulation = [s.syllables * 1000 / s.voiced_ms for s in kept if s.voiced_ms]
    speech = [s.syllables * 1000 / s.span_ms for s in kept if s.span_ms]
    return {
        "stretches": len(kept),
        "words": words,
        "syllables": syllables,
        "voiced_s": round(voiced_s, 1),
        "span_s": round(span_s, 1),
        "articulation_sps": round(syllables / voiced_s, 2) if voiced_s else None,
        "speech_sps": round(syllables / span_s, 2) if span_s else None,
        "articulation_wpm": round(words * 60 / voiced_s) if voiced_s else None,
        "speech_wpm": round(words * 60 / span_s) if span_s else None,
        "per_stretch_articulation_sps": _quantiles(articulation),
        "per_stretch_speech_sps": _quantiles(speech),
        "pauses": len(pauses),
        "median_pause_ms": round(statistics.median(pauses)) if pauses else None,
        # Within a stretch: voiced time over stretch time, so a long silence between exam parts
        # does not dilute it.
        "speech_share": round(voiced_s / span_s, 3) if span_s else None,
        "file_speech_share": round(voiced_s / duration_s, 3) if duration_s else None,
    }


AUDIO_SUFFIXES = {".mp3", ".mp4", ".wav", ".m4a", ".flac", ".ogg"}


def audio_files(paths: Iterable[Path]) -> list[Path]:
    """The audio files named by `paths`, a directory standing for the audio files directly in it."""

    found: list[Path] = []
    for path in paths:
        if path.is_dir():
            found.extend(sorted(p for p in path.iterdir() if p.suffix.lower() in AUDIO_SUFFIXES))
        else:
            found.append(path)
    return found


def cached_words(path: Path, cache_dir: Path | None) -> list[Word]:
    """`cues.heard_words`, remembered as JSON beside nothing but its own size and modified time.

    The cache key is the file's name, size and modification time, so a replaced recording is heard
    again. Transcription is the only slow step; everything after it is arithmetic.
    """

    from .cues import heard_words

    if cache_dir is None:
        return heard_words(path)
    stat = path.stat()
    key = hashlib.sha256(f"{path.resolve()}:{stat.st_size}:{stat.st_mtime_ns}".encode()).hexdigest()[:20]
    target = cache_dir / f"{path.stem}-{key}.json"
    if target.exists():
        return [Word(*row) for row in json.loads(target.read_text())]
    words = heard_words(path)
    cache_dir.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps([[w.text, w.start_ms, w.end_ms] for w in words], ensure_ascii=False))
    return words


def measure_pace(paths: Sequence[Path], cache_dir: Path | None = None) -> dict[str, Any]:
    """Per-file and pooled pace of the audio files in `paths`."""

    import subprocess

    files: list[dict[str, Any]] = []
    groups: list[list[Stretch]] = []
    for path in audio_files(paths):
        words = cached_words(path, cache_dir)
        duration = float(
            subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                capture_output=True,
                text=True,
                check=True,
            ).stdout
        )
        found = stretches(words)
        groups.append(found)
        files.append({"file": path.name, "duration_s": round(duration, 1), **summarize([found], duration)})
    return {"files": files, "aggregate": summarize(groups)}
