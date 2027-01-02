"""How much room files really take, and how much removing them would really give back.

A render tree is made of APFS clones of assets (`graph.assets.place_copy`), so one recording is
listed twice and stored once. Adding up file sizes counts it twice, and deleting one of the two
files frees nothing. The file system knows which files share their blocks, and this module asks it:
a clone family (files with one clone id) gives its blocks back only when its last member goes.

Anywhere but on APFS every file is counted for itself, by its allocated blocks.
"""

from __future__ import annotations

import ctypes
import os
import struct
import sys
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

# `sys/attr.h`. The three attributes are "common extended" ones, asked for in the fork field and
# returned in this order.
ATTR_BIT_MAP_COUNT = 5
ATTR_CMN_RETURNED_ATTRS = 0x80000000
ATTR_CMNEXT_PRIVATESIZE = 0x00000008
ATTR_CMNEXT_CLONEID = 0x00000100
ATTR_CMNEXT_CLONE_REFCNT = 0x00001000
FSOPT_ATTR_CMN_EXTENDED = 0x00000020
CLONE_ATTRS = ATTR_CMNEXT_PRIVATESIZE | ATTR_CMNEXT_CLONEID | ATTR_CMNEXT_CLONE_REFCNT
#: Length, the five returned attribute sets, then private size, clone id and clone count.
CLONE_REPLY = struct.Struct("=I5IqQI")


@dataclass(frozen=True)
class Blocks:
    #: Everything the file occupies, shared blocks included.
    size: int
    #: What only this file occupies.
    private: int
    #: The clone family, and how many files on the volume are in it.
    family: tuple[int, int] | None = None
    members: int = 1


@lru_cache(maxsize=1)
def _libc() -> Any:
    return ctypes.CDLL(None, use_errno=True)


def blocks_of(path: Path) -> Blocks:
    """Nothing at all for a file that is gone: a render may be putting its files in place."""

    try:
        stat = path.stat()
    except FileNotFoundError:
        return Blocks(0, 0)
    size = stat.st_blocks * 512
    if sys.platform != "darwin":
        return Blocks(size, size)
    request = struct.pack(
        "=HHIIIII", ATTR_BIT_MAP_COUNT, 0, ATTR_CMN_RETURNED_ATTRS, 0, 0, 0, CLONE_ATTRS
    )
    reply = ctypes.create_string_buffer(CLONE_REPLY.size)
    failed = _libc().getattrlist(
        os.fsencode(path), request, reply, ctypes.c_size_t(len(reply)), FSOPT_ATTR_CMN_EXTENDED
    )
    if failed:
        return Blocks(size, size)
    *_, returned, private, clone_id, members = CLONE_REPLY.unpack(reply.raw)
    if returned & CLONE_ATTRS != CLONE_ATTRS or members < 2:
        return Blocks(size, size)
    return Blocks(size, private, (stat.st_dev, clone_id), members)


def files_under(path: Path) -> list[Path]:
    return [entry for entry in path.rglob("*") if entry.is_file() and not entry.is_symlink()]


def occupied(areas: Sequence[Iterable[Path]]) -> list[int]:
    """The room each area takes, with blocks that several files share counted once.

    They count for the first area that holds them, so the figures add up to the whole.
    """

    seen: set[tuple[int, int]] = set()
    totals = []
    for files in areas:
        total = 0
        for path in files:
            blocks = blocks_of(path)
            if blocks.family is None or blocks.family not in seen:
                total += blocks.size
            else:
                total += blocks.private
            if blocks.family is not None:
                seen.add(blocks.family)
        totals.append(total)
    return totals


def freed(parts: Sequence[Iterable[Path]]) -> list[int]:
    """What removing **all** the parts together gives back, split between them.

    Shared blocks count only when every file that shares them is in the parts, wherever on the
    volume the others are, and then for the first part that holds one of them.
    """

    totals = [0] * len(parts)
    families: dict[tuple[int, int], list[tuple[int, Blocks]]] = {}
    for index, files in enumerate(parts):
        for path in files:
            blocks = blocks_of(path)
            if blocks.family is None:
                totals[index] += blocks.size
            else:
                families.setdefault(blocks.family, []).append((index, blocks))
    for members in families.values():
        for index, blocks in members:
            totals[index] += blocks.private
        first, blocks = members[0]
        if len(members) == blocks.members:
            totals[first] += blocks.size - blocks.private
    return totals
