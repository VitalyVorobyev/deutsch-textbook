"""Renders and the clean-up, kept apart by a lock on the studio's work directory."""

from __future__ import annotations

import fcntl
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

#: Held shared by everything that writes nodes into the store, and alone by the clean-up
#: (`library.py`). The kernel lets go of it with the process, so a crash never leaves it behind.
LOCK_FILE = "render.lock"


class StoreBusy(RuntimeError):
    """The clean-up was asked to run while a render was using the store."""


@contextmanager
def writing_nodes(root: Path) -> Iterator[None]:
    """Hold the store for a render: any number at once, and never together with a clean-up.

    A render takes an asset's digest from the cache and reads the file some nodes later. A clean-up
    in between would remove a file the render has already decided not to make again.
    """

    with _store_lock(root, fcntl.LOCK_SH):
        yield


@contextmanager
def cleaning(root: Path) -> Iterator[None]:
    """Hold the store alone, or raise `StoreBusy` at once when a render has it."""

    with _store_lock(root, fcntl.LOCK_EX | fcntl.LOCK_NB):
        yield


@contextmanager
def _store_lock(root: Path, mode: int) -> Iterator[None]:
    with (root / LOCK_FILE).open("a") as handle:
        try:
            fcntl.flock(handle, mode)
        except BlockingIOError as error:
            raise StoreBusy("a render is in progress; clean up when it has finished") from error
        yield
