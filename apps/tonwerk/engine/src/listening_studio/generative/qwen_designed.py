"""Qwen3-TTS **1.7B Base**, behind the gateway: every roster character's designed voice.

The production speech engine of the roster (ADR 0013). Each character speaks through one designed
synthetic reference — a clip the VoiceDesign checkpoint spoke from a written description of a
fictional person — and this checkpoint clones it for every line. One model, one checkpoint, and
the character's catalog pace brings the clones back to the corpus's speaking rate.

A sibling of `qwen_clone.QwenBaseClone`, not a mode of it. The consented engine resolves a stored
*person* through the consent store; this one resolves a *synthetic* reference by digest, needs no
consent, and runs on the larger checkpoint. One class answering both would have to say "it
depends" to the questions the manifest asks of it.

**A long line is spoken in parts.** A take stops at `MAX_NEW_TOKENS`, so a line longer than
`TAKE_CHARS` is spoken in parts that end with a sentence and written as one take: the script, its
turns and its cues stay as they are. A shorter line is one take.

**A cast member names its voice by the reference's SHA-256** (`VoiceSpec.voice`), and `voice_ref`
stays null. The digest is in the request, so the synth node's hash covers the reference bytes.

**The references are injected.** The engine never looks up the store or the app-data root; the
caller resolves the digests the cast names (`generative.designed.resolve_designed`) and a digest
that was not resolved is refused here rather than spoken in some other voice.
"""

from __future__ import annotations

import gc
import re
import sys
from pathlib import Path
from typing import Any, Mapping

from .gateway import AudioAsset, DesignedVoice, SpeechRequest
from .locks import locked_snapshot
from .qwen_clone import MAX_NEW_TOKENS

#: The longest line spoken as one take, and so the longest sentence that can be spoken at all.
#: `MAX_NEW_TOKENS` is 19.1 s of speech: a line of 451 characters came out 19.12 s long, without
#: its last sentence. The slowest published line of more than 200 characters was spoken at 15.3
#: characters a second, which puts 270 characters at 17.6 s.
TAKE_CHARS = 270
#: What a longer line is packed into: whole sentences, well inside one take.
PART_CHARS = 220
#: The silence between two parts of one line. The takes bring a little of their own.
SENTENCE_PAUSE_S = 0.25
#: The fade on either side of a join, so that a take cut off mid-wave does not click.
JOIN_FADE_S = 0.01

#: Words whose full stop ends no sentence. A single letter and a number count the same way.
ABBREVIATIONS = frozenset(
    "abs bzw ca dr etc evtl ggf inkl max mind min nr prof sog st str tel usw vgl".split()
)
#: Quotation marks by what they do; `"`, `»` and `«` open and close by turns.
OPENING_QUOTES = "„‚"
CLOSING_QUOTES = "“‘”’"


def sentences(text: str) -> list[str]:
    """The sentences of `text`: cut after . ! ? or …, never inside quotation marks.

    A full stop after an abbreviation, a single letter or a number ("z. B.", "3. Mai") cuts
    nothing, and neither does one before a lower-case word.
    """

    found: list[str] = []
    start = depth = 0
    straight = guillemet = False
    for index, char in enumerate(text):
        if char in OPENING_QUOTES:
            depth += 1
        elif char in CLOSING_QUOTES:
            depth = max(depth - 1, 0)
        elif char == '"':
            straight = not straight
        elif char in "«»":
            guillemet = not guillemet
        if not char.isspace() or depth or straight or guillemet:
            continue
        head = text[start:index].rstrip()
        ended = head.rstrip(CLOSING_QUOTES + '"»«)')
        following = text[index:].lstrip()
        if not ended.endswith((".", "!", "?", "…")) or not following or following[0].islower():
            continue
        if ended.endswith(".") and not ended.endswith(".."):
            word = re.split(r"[\s.(„‚»«\"]+", ended[:-1])[-1]
            name = word.casefold()
            if len(name) == 1 or name.isdigit() or name in ABBREVIATIONS or name.endswith("str"):
                continue
        found.append(head.strip())
        start = index
    found.append(text[start:].strip())
    return [sentence for sentence in found if sentence]


def take_texts(text: str) -> list[str]:
    """`text` as it is, or whole sentences of it gathered into parts that each fit one take."""

    if len(text) <= TAKE_CHARS:
        return [text]
    parts: list[str] = []
    for sentence in sentences(text):
        if len(sentence) > TAKE_CHARS:
            raise ValueError(
                f"a sentence of {len(sentence)} characters does not fit in one take (at most "
                f"{TAKE_CHARS}): {sentence[:60]!r}…; split it in the script"
            )
        if parts and len(parts[-1]) + 1 + len(sentence) <= PART_CHARS:
            parts[-1] += " " + sentence
        else:
            parts.append(sentence)
    return parts


def speech_level(take: Any, rate: int) -> float:
    """The RMS of a take's speech: of its 20 ms frames within 25 dB of the loudest one."""

    import numpy as np

    size = rate // 50
    frames = take[: len(take) // size * size].reshape(-1, size).astype(np.float64)
    power = (frames**2).mean(axis=1)
    return float(np.sqrt(power[power > power.max() * 10**-2.5].mean())) if power.any() else 0.0


def match_levels(takes: list[Any], rate: int) -> list[Any]:
    """The parts of one line at one loudness, that of all of them together, without clipping.

    Two takes of one voice can differ by several decibels, which a listener hears as the speaker
    stepping back in the middle of a line.
    """

    import numpy as np

    levels = [speech_level(take, rate) for take in takes]
    if not all(levels):
        return takes
    target = speech_level(np.concatenate(takes), rate)
    return [
        take * take.dtype.type(min(target / level, 0.99 / float(np.abs(take).max())))
        for take, level in zip(takes, levels)
    ]


class QwenDesignedClone:
    """Cloned speech from a designed synthetic reference held in app data."""

    name = "qwen_tts_designed"
    revision = "fd4b254389122332181a7c3db7f27e918eec64e3"
    model_id = "Qwen/Qwen3-TTS-12Hz-1.7B-Base"
    adapter_code_revision = "QwenLM/Qwen3-TTS@022e286b98fbec7e1e916cb940cdf532cd9f488e"
    #: Matches the `qwen_tts_designed` entry in `models.lock.json`; `tests/test_designed.py` holds
    #: them equal.
    license = "Apache-2.0"
    #: The Base checkpoint takes no instruction: `generate_voice_clone` has no `instruct`. The
    #: delivery a designed voice has is the one its description gave the reference.
    supports_style = False

    def __init__(self, designed: Mapping[str, DesignedVoice] | None = None) -> None:
        self._designed: dict[str, DesignedVoice] = dict(designed or {})
        self._model: Any = None
        self._prompts: dict[str, Any] = {}

    def voice_for(self, request: SpeechRequest) -> DesignedVoice:
        """The designed reference this request names, or a refusal that says why.

        Separate from `generate` so the refusals hold without the speech runtime installed: a cast
        on a digest this machine does not hold must never be answered in another voice.
        """

        if request.params:
            raise ValueError(f"{self.name} accepts no engine parameters: {sorted(request.params)}")
        if request.voice_ref is not None:
            raise ValueError(
                f"{self.name} speaks designed voices, not consented ones ({request.voice_ref}); "
                "cast a consented voice on qwen_tts_base"
            )
        voice = self._designed.get(request.voice)
        if voice is None:
            raise ValueError(
                f"{self.name} was not given designed reference {request.voice[:12]}; the clip is "
                "not in this studio's app data, or the caller did not resolve it — run "
                "`atlas-listening voices adopt-designed <run>` on this machine"
            )
        return voice

    def generate(self, request: SpeechRequest, target: Path) -> AudioAsset:
        voice = self.voice_for(request)
        texts = take_texts(request.text)
        try:
            import numpy as np
            import soundfile as sf
            import torch
            from qwen_tts import Qwen3TTSModel
        except ImportError as exc:
            raise RuntimeError(
                "Install the pinned Qwen MLX adapter before generating audio"
            ) from exc

        if self._model is None:
            # float32 on MPS, stated rather than inherited: `QwenSpeech` records why.
            self._model = Qwen3TTSModel.from_pretrained(
                locked_snapshot(self.model_id, self.revision),
                device_map="mps" if torch.backends.mps.is_available() else "cpu",
                dtype=torch.float32,
            )

        prompt = self._prompt_for(voice)
        takes: list[Any] = []
        for text in texts:
            torch.manual_seed(request.seed)
            wavs, rate = self._model.generate_voice_clone(
                text=text,
                language=request.language,
                voice_clone_prompt=prompt,
                # The bound `qwen_clone` documents: an unbounded generation is a take that keeps
                # talking after the line ended.
                max_new_tokens=MAX_NEW_TOKENS,
            )
            _empty_device_cache()
            takes.append(wavs[0])
        audio = takes[0]
        if len(takes) > 1:
            fade = np.linspace(0.0, 1.0, int(rate * JOIN_FADE_S), dtype=audio.dtype)
            pause = np.zeros(int(rate * SENTENCE_PAUSE_S), dtype=audio.dtype)
            joined: list[Any] = []
            for index, take in enumerate(match_levels(takes, rate)):
                take = take.copy()
                if index:
                    take[: len(fade)] *= fade
                    joined.append(pause)
                if index < len(takes) - 1:
                    take[-len(fade) :] *= fade[::-1]
                joined.append(take)
            audio = np.concatenate(joined)
        target.parent.mkdir(parents=True, exist_ok=True)
        sf.write(target, audio, rate)
        return AudioAsset.record(
            target,
            int(rate),
            engine=self.name,
            model_id=self.model_id,
            model_revision=self.revision,
            adapter_code_revision=self.adapter_code_revision,
            license=self.license,
            seed=request.seed,
            request_sha256=request.sha256(),
            params=request.params,
        )

    def release(self) -> None:
        """Drop the weights and the prompts. The next `generate` loads them again."""

        self._model = None
        self._prompts = {}
        gc.collect()
        _empty_device_cache()

    def _prompt_for(self, voice: DesignedVoice) -> Any:
        """The clone prompt, built once per reference per process, exactly as the evaluation did.

        The reference transcript conditions the clone (`x_vector_only_mode=False`), which is how
        `evaluation.QwenEvaluationBackend.clone` produced the takes the owner chose.
        """

        cached = self._prompts.get(voice.reference_sha256)
        if cached is None:
            cached = self._model.create_voice_clone_prompt(
                ref_audio=str(voice.reference_path),
                ref_text=voice.reference_text,
                x_vector_only_mode=False,
            )
            self._prompts[voice.reference_sha256] = cached
        return cached


def _empty_device_cache() -> None:
    """Hand the buffers a generation freed back to the system.

    The MPS allocator keeps them, so the process grew with every longer line, far past the size of
    the weights, and pushed the machine into swap. Emptying the cache does not change the take.
    """

    torch = sys.modules.get("torch")
    if torch is not None and torch.backends.mps.is_available():
        torch.mps.empty_cache()
