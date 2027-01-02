"""What the studio keeps on disk, and the clean-up for the part of it that can be made again.

Beside the database, `assets/` holds every take, generated sound and working file by the hash of
its bytes, `cache/` says which node made which asset, `renders/<scene sha>/<variant>/` holds one
tree for every revision ever rendered, and `replaced/` the published bytes a republish backed up.
`voices/`, `sources/` and `evaluations/` are a person's material. The clean-up touches `renders/`,
`assets/` and the folders of crashed renders, and nothing else.

**What a model made or a person brought in is never removed.** A take cannot be had twice: the
model behind it may have moved on. What ffmpeg computes from a take can, and that is most of the
disk, because a line's `track` is as long as its whole scene. So four things may go:

* **old renders** — the whole tree of a revision that is not one of its project's newest `keep`,
  not signed and not published;
* **the working copies of a finished render** (published or signed) — its stems, `dry.wav` and
  `qa.wav`. Its master, MP3, manifest and cached peaks stay;
* **working assets** — the audio of the kinds in `REMOVABLE_KINDS`, an allowlist: an unknown kind
  and a file with no sidecar stay. So does every asset a tree that stays whole was made from, which
  keeps the next render of a scene in work cheap. The sidecar stays too: it is the record of how to
  make the file again;
* **leftovers** — a `scene-render-*` folder that a crashed render left more than a day ago.

A tree stays whole while its scene is in work: the newest revision of a project that is not
exported, or a published scene whose master is no longer the published one.

**A tree is removed or reduced only when it can be made again**: a revision still hashes to its
scene, and every take and sound its manifest names is in the store. A tree without either stays as
it is and is reported, because its files are all there is.

Rendering a cleaned scene calls no model. With the ffmpeg and LAME it was made with, the bytes are
the same too. A newer ffmpeg writes its own version into every WAV header, and a newer LAME encodes
differently, so the same samples come back under another hash. The published files do not change,
but the scene goes back to QA (`Store.stage_after_render`).
"""

from __future__ import annotations

import json
import logging
import shutil
import time
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, TypedDict

from .disk import files_under, freed, occupied
from .domain import Stage
from .storage import Store
from .store_lock import StoreBusy, cleaning

log = logging.getLogger(__name__)

#: Revisions per project whose renders stay: the head, and the take before it to compare against.
DEFAULT_KEEP = 2

#: The trees `disk_usage` reports, in the order Tonwerk lists them. Blocks a render shares with the
#: asset it was cloned from are counted under `assets`.
AREAS = ("assets", "renders", "cache", "replaced")

#: The sidecar kinds of files that ffmpeg computes from other assets. Everything else stays.
REMOVABLE_KINDS = frozenset({"track", "loudnorm", "pace", "mix", "encode"})

#: The artifact kinds a finished render can do without, as `render.json` names them.
WORKING_ARTIFACTS = frozenset({"stem", "dry", "qa"})

LEFTOVER_AGE_S = 24 * 3600
#: A render holds the store's lock. One started by an older engine does not, so a work folder that
#: was written to this recently counts as a render too.
ACTIVE_AGE_S = 3600


@dataclass(frozen=True)
class RenderTree:
    scene_sha256: str
    #: Why it stays, or None when it may be removed whole.
    kept_because: str | None
    #: Published or signed, and nothing newer in work: its working copies may go.
    finished: bool = False
    #: It stays only because there is no way to make it again.
    irreplaceable: bool = False
    #: The working copies a finished tree still holds.
    spare: tuple[Path, ...] = ()
    #: Every asset its manifests name.
    assets: frozenset[str] = frozenset()


@dataclass(frozen=True)
class Part:
    """One category of the clean-up: whole folders, and single files."""

    name: str
    items: int
    folders: list[Path] = field(default_factory=list)
    files: list[Path] = field(default_factory=list)

    def every_file(self) -> list[Path]:
        return [*self.files, *(path for folder in self.folders for path in files_under(folder))]


class PartReport(TypedDict):
    part: str
    items: int
    bytes: int


class Report(TypedDict):
    bytes: int
    parts: list[PartReport]


def published_masters(repo: Path) -> dict[str, str | None]:
    """Scene sha → master sha, from every scene-era provenance manifest. Older ones name no scene."""

    found: dict[str, str | None] = {}
    for path in (repo / "data" / "audio-provenance").rglob("*.json"):
        manifest = _read(path)
        sha = manifest.get("scene_sha256")
        if isinstance(sha, str):
            found[sha] = manifest.get("master_audio_sha256")
    return found


def _read(path: Path) -> dict[str, Any]:
    """A JSON object, or an empty one for a file that is missing or is not one."""

    try:
        loaded = json.loads(path.read_text())
    except (OSError, ValueError):
        return {}
    return loaded if isinstance(loaded, dict) else {}


def _asset_files(root: Path) -> dict[str, Path]:
    directory = root / "assets"
    if not directory.is_dir():
        return {}
    return {path.stem: path for path in directory.iterdir() if path.suffix != ".json"}


def render_trees(store: Store, repo: Path, keep: int) -> list[RenderTree]:
    """Every tree under `renders/`, each with its verdict."""

    if keep < 1:
        raise ValueError("keep must be at least 1: a project's head revision is always kept")
    newest: dict[int, list[tuple[int, str]]] = {}
    signed: set[str] = set()
    known: set[str] = set()
    for project_id, number, sha, approved in store.revision_index():
        newest.setdefault(project_id, []).append((number, sha))
        known.add(sha)
        if approved:
            signed.add(sha)
    recent = {
        sha
        for revisions in newest.values()
        for _, sha in sorted(revisions, reverse=True)[:keep]
    }
    in_work = {
        revision.scene_sha256
        for project, revision in store.scene_rows()
        if Stage(project.stage) != Stage.EXPORTED
    }
    published = published_masters(repo)
    present = _asset_files(store.root)
    root = store.root / "renders"
    trees: list[RenderTree] = []
    for directory in sorted(root.iterdir()) if root.is_dir() else []:
        if not directory.is_dir():
            continue
        sha = directory.name
        manifests = {path.parent: _read(path) for path in directory.glob("*/render.json")}
        nodes = [node for manifest in manifests.values() for node in manifest.get("nodes") or []]
        reason = (
            "published"
            if sha in published
            else "signed"
            if sha in signed
            else f"one of the newest {keep}"
            if sha in recent
            else None
        )
        finished = sha in published or sha in signed
        if sha in in_work:
            reason, finished = reason or "in work", False
        elif sha in published and published[sha] not in (None, _master(manifests)):
            reason, finished = "published, and rendered differently since", False
        lost = (
            "no revision has this scene any more"
            if sha not in known
            else "a take it was mixed from is gone"
            if any(
                node["type"] not in REMOVABLE_KINDS and node["asset"] not in present
                for node in nodes
            )
            else None
        )
        irreplaceable = lost is not None and (reason is None or finished)
        if irreplaceable:
            reason, finished = lost, False
        trees.append(
            RenderTree(
                scene_sha256=sha,
                kept_because=reason,
                finished=finished,
                irreplaceable=irreplaceable,
                spare=tuple(
                    path
                    for variant, manifest in manifests.items()
                    for path in _working_copies(variant, manifest)
                )
                if finished
                else (),
                assets=frozenset(str(node["asset"]) for node in nodes),
            )
        )
    return trees


def _master(manifests: dict[Path, dict[str, Any]]) -> str | None:
    """The master of the published variant, as this tree has it."""

    for variant, manifest in manifests.items():
        if variant.name == "natural":
            for artifact in manifest.get("artifacts") or []:
                if artifact.get("kind") == "master":
                    return str(artifact.get("sha256"))
    return None


def _working_copies(variant: Path, manifest: dict[str, Any]) -> list[Path]:
    """A variant's stems, dry mix and QA cut, when its master and its MP3 are there to stay."""

    if not ((variant / "master.wav").is_file() and (variant / "publish.mp3").is_file()):
        return []
    declared = [
        variant / str(artifact.get("path"))
        for artifact in manifest.get("artifacts") or []
        if artifact.get("kind") in WORKING_ARTIFACTS
    ]
    return [path for path in declared if path.is_file()]


def working_assets(
    root: Path, trees: Iterable[RenderTree], only: frozenset[str] | None = None
) -> list[Path]:
    """The audio of every asset that can be computed again and that no tree in work needs."""

    needed = {
        asset
        for tree in trees
        if tree.kept_because is not None and not tree.finished
        for asset in tree.assets
    }
    present = _asset_files(root)

    def record(sha: str) -> dict[str, Any]:
        return _read(root / "assets" / f"{sha}.json")

    found: list[Path] = []
    for sha, path in sorted(present.items()):
        if sha in needed or (only is not None and sha not in only):
            continue
        made = record(sha)
        if made.get("kind") not in REMOVABLE_KINDS or made.get("file") != path.name:
            continue
        # A file computed from a take that is gone is what is left of that take.
        if any(
            source not in present and record(source).get("kind") not in REMOVABLE_KINDS
            for source in made.get("inputs") or []
        ):
            continue
        found.append(path)
    return found


def leftovers(root: Path, now: float) -> list[Path]:
    """The work folders of renders that crashed, once nothing has written to them for a day."""

    return [
        folder
        for folder in sorted(root.glob("scene-render-*"))
        if folder.is_dir() and now - _last_write(folder) > LEFTOVER_AGE_S
    ]


def _last_write(folder: Path) -> float:
    """When the folder last changed: now, when a file in it goes while it is being read."""

    try:
        return max(path.stat().st_mtime for path in [folder, *folder.iterdir()])
    except FileNotFoundError:
        return time.time()


def _parts(store: Store, trees: list[RenderTree], now: float) -> list[Part]:
    old = [store.root / "renders" / tree.scene_sha256 for tree in trees if not tree.kept_because]
    crashed = leftovers(store.root, now)
    return [
        Part("old-renders", len(old), folders=old),
        *_working_parts(store, trees),
        Part("leftovers", len(crashed), folders=crashed),
    ]


def _working_parts(
    store: Store, trees: list[RenderTree], scenes: frozenset[str] | None = None
) -> list[Part]:
    """The working copies and assets of finished renders: of `scenes`, or of everything."""

    chosen = [tree for tree in trees if scenes is None or tree.scene_sha256 in scenes]
    spare = [tree for tree in chosen if tree.spare]
    only = None if scenes is None else frozenset(row for tree in chosen for row in tree.assets)
    assets = working_assets(store.root, trees, only)
    return [
        Part("finished-renders", len(spare), files=[path for tree in spare for path in tree.spare]),
        Part("working-assets", len(assets), files=assets),
    ]


def _report(parts: list[Part]) -> Report:
    sizes = freed([part.every_file() for part in parts])
    return {
        "bytes": sum(sizes),
        "parts": [
            {"part": part.name, "items": part.items, "bytes": size}
            for part, size in zip(parts, sizes, strict=True)
        ],
    }


def disk_usage(store: Store, repo: Path, keep: int) -> dict[str, object]:
    """What is there and what a clean-up would free, in blocks on disk and not in file sizes."""

    trees = render_trees(store, repo, keep)
    return {
        "root": str(store.root),
        "areas": dict(
            zip(AREAS, occupied([files_under(store.root / area) for area in AREAS]), strict=True)
        ),
        "renders": len(trees),
        "keep": keep,
        "reapable": _report(_parts(store, trees, time.time())),
        "irreplaceable": [
            {"scene_sha256": tree.scene_sha256, "reason": tree.kept_because}
            for tree in trees
            if tree.irreplaceable
        ],
    }


@contextmanager
def _alone(root: Path) -> Iterator[None]:
    """The store to itself, or `StoreBusy`."""

    with cleaning(root):
        for prefix in ("scene-render-*", "sound-gen-*"):
            for folder in root.glob(prefix):
                if folder.is_dir() and time.time() - _last_write(folder) < ACTIVE_AGE_S:
                    raise StoreBusy(
                        f"{folder.name} was written to within the last hour, so a render may be in "
                        "progress; if it crashed, clean up in an hour"
                    )
        yield


def _remove(parts: list[Part]) -> Report:
    report = _report(parts)
    for part in parts:
        for path in part.files:
            path.unlink(missing_ok=True)
            if path.parent.name == "stems" and not any(path.parent.iterdir()):
                path.parent.rmdir()
        for folder in part.folders:
            shutil.rmtree(folder)
    return report


def reap(store: Store, repo: Path, keep: int) -> dict[str, object]:
    """Remove everything `disk_usage` lists as reapable, and say what it freed.

    Raises `StoreBusy`, and removes nothing, while a render is in progress.
    """

    with _alone(store.root):
        parts = _parts(store, render_trees(store, repo, keep), time.time())
        return {"keep": keep, **_remove(parts)}


def tidy_published(store: Store, repo: Path, slugs: Iterable[str]) -> int:
    """Remove the working copies of these projects' finished renders, and say what it freed.

    Every publish ends with this. Publishing is the moment a scene stops being worked on: until
    then the editor plays the stems and QA reads `dry.wav` and `qa.wav`. It never fails the publish
    that called it: what it leaves behind, the next clean-up takes.
    """

    wanted = set(slugs)
    try:
        with _alone(store.root):
            projects = {row.id for row, _ in store.scene_rows() if row.slug in wanted}
            scenes = frozenset(
                sha for project, _, sha, _ in store.revision_index() if project in projects
            )
            trees = render_trees(store, repo, DEFAULT_KEEP)
            return _remove(_working_parts(store, trees, scenes))["bytes"]
    except (StoreBusy, OSError) as error:
        log.warning("the working copies of what was published stay for now: %s", error)
        return 0
