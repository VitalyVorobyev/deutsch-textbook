"""Archive, fork and the clean-up: the library's three operations on the studio's state.

Each is checked against what it must not lose. An archive keeps every revision, a fork never
inherits a signature, and the clean-up removes nothing that only a model or a person could make
again, and nothing of a scene still in work.
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path
from typing import Any

import pytest
from conftest import RUNNER, flat
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

import listening_studio.scene.cli as scene_cli
from listening_studio.disk import files_under, freed, occupied
from listening_studio.domain import Bilingual, Stage
from listening_studio.generative.fake import FakeSound, FakeSpeech
from listening_studio.graph.assets import place_copy, sha256_file
from listening_studio.graph.render import RenderResult, render_scene
from listening_studio.graph.scene_qa import scene_qa
from listening_studio.library import disk_usage, reap, render_trees
from listening_studio.scene.model import Scene
from listening_studio.storage import SceneProject, SceneRevision, Store
from listening_studio.store_lock import StoreBusy, writing_nodes
from listening_studio.web import app
from test_graph_render import cafe_scene, render, tone_in_store

AUTH = {"Authorization": "Bearer test"}


def render_tree(store: Store, sha: str, size: int = 1000) -> None:
    directory = store.root / "renders" / sha / "natural"
    directory.mkdir(parents=True)
    (directory / "master.wav").write_bytes(b"\0" * size)


def revisions(store: Store, slug: str, count: int) -> list[str]:
    """A project with `count` revisions, each with a render tree. Returns their shas, oldest first."""

    scene = cafe_scene(tone_in_store(store.root)).model_copy(update={"slug": slug})
    project = store.create_scene(scene)
    shas = [scene.sha256()]
    for number in range(2, count + 1):
        scene = scene.model_copy(update={"title": Bilingual(en=f"Take {number}", ru="Дубль")})
        shas.append(store.revise_scene(project.id, scene).scene_sha256)
    for sha in shas:
        render_tree(store, sha)
    return shas


def test_the_reaper_keeps_the_newest_signed_and_published_takes(tmp_path: Path) -> None:
    store = Store(tmp_path / "studio" / "db.sqlite3")
    repo = tmp_path / "repo"
    shas = revisions(store, "ls-cafe-01", 5)
    render_tree(store, "f" * 64)  # a tree no revision hashes to any more

    # Revision 1 was published from; revision 2 carries a completed approval.
    provenance = repo / "data" / "audio-provenance" / "a1"
    provenance.mkdir(parents=True)
    (provenance / "ls-cafe-01.json").write_text(json.dumps({"scene_sha256": shas[0]}))
    with Session(store.engine) as session:
        session.execute(
            update(SceneRevision)
            .where(SceneRevision.scene_sha256 == shas[1])
            .values(approval_json=json.dumps({"status": "complete"}))
        )
        session.commit()

    verdicts = {tree.scene_sha256: tree.kept_because for tree in render_trees(store, repo, 2)}
    assert verdicts[shas[0]] == "published"
    assert verdicts[shas[1]] == "signed"
    assert verdicts[shas[2]] is None
    assert verdicts[shas[3]] == "one of the newest 2"
    assert verdicts[shas[4]] == "one of the newest 2"
    # No revision can render it again, so it stays and is reported.
    assert verdicts["f" * 64] == "no revision has this scene any more"

    usage = disk_usage(store, repo, 2)
    assert usage["renders"] == 6
    assert usage["irreplaceable"] == [
        {"scene_sha256": "f" * 64, "reason": "no revision has this scene any more"}
    ]
    assert part(usage["reapable"], "old-renders")["items"] == 1

    reap(store, repo, 2)
    left = {path.name for path in (store.root / "renders").iterdir()}
    assert left == {"f" * 64, *shas} - {shas[2]}
    assert part(disk_usage(store, repo, 2)["reapable"], "old-renders")["items"] == 0


# -- what ffmpeg can make again -----------------------------------------------


def part(report: Any, name: str) -> Any:
    return next(row for row in report["parts"] if row["part"] == name)


class Studio:
    """One scene rendered by the fake engines, with its project at the stage a test asks for."""

    def __init__(self, tmp_path: Path) -> None:
        self.store = Store(tmp_path / "studio" / "db.sqlite3")
        self.root = self.store.root
        self.repo = tmp_path / "repo"
        self.scene = cafe_scene(tone_in_store(self.root))
        self.project = self.store.create_scene(self.scene)
        self.result: RenderResult = render(self.scene, self.root)
        self.directory = self.result.directory

    def at(self, stage: Stage) -> None:
        with Session(self.store.engine) as session:
            session.execute(update(SceneProject).values(stage=stage))
            session.commit()

    def publish(self) -> None:
        """The two facts a publish leaves: a manifest in the repository and the stage."""

        provenance = self.repo / "data" / "audio-provenance" / "a2"
        provenance.mkdir(parents=True, exist_ok=True)
        (provenance / f"{self.scene.slug}.json").write_text(
            json.dumps(
                {
                    "scene_sha256": self.scene.sha256(),
                    "master_audio_sha256": self.result.master_sha256,
                }
            )
        )
        self.at(Stage.EXPORTED)

    def reap(self) -> Any:
        return reap(self.store, self.repo, 2)

    def kinds(self) -> set[str]:
        """The sidecar kinds of the audio that is still in the store."""

        assets = self.root / "assets"
        return {
            json.loads(path.with_suffix(".json").read_text())["kind"]
            for path in assets.iterdir()
            if path.suffix != ".json"
        }

    def asset_of(self, node_type: str) -> Path:
        sha = next(row.asset for row in self.result.nodes if row.type == node_type)
        return self.root / "assets" / f"{sha}.wav"


@pytest.fixture
def studio(tmp_path: Path) -> Studio:
    return Studio(tmp_path)


class NoSpeech(FakeSpeech):
    def generate(self, request: Any, target: Path) -> Any:
        raise AssertionError("a cleaned scene asked the speech engine for a take")


class NoSound(FakeSound):
    def generate(self, request: Any, target: Path) -> Any:
        raise AssertionError("a cleaned scene asked the sound engine for a sound")


def test_a_cleaned_scene_renders_to_the_same_bytes_without_a_model(studio: Studio) -> None:
    before = {row.path.name: row.sha256 for row in studio.result.artifacts}
    studio.publish()
    report = studio.reap()
    assert part(report, "finished-renders")["items"] == 1
    assert part(report, "working-assets")["items"] > 0
    assert sorted(path.name for path in studio.directory.iterdir()) == [
        "master.wav",
        "publish.mp3",
        "render.json",
    ]
    assert studio.kinds() == {"speech-take", "generated-sound", "import", "test-fixture"}

    again = render_scene(
        studio.scene,
        studio.root,
        speech_engines={"fake": NoSpeech()},
        sound_engine=NoSound(),
    )
    assert {row.path.name: row.sha256 for row in again.artifacts} == before
    assert not again.master_changed
    assert all(sha256_file(row.path) == row.sha256 for row in again.artifacts)
    assert {row.type for row in again.nodes if not row.cached} == {
        "pace", "track", "mix", "loudnorm", "encode"
    }


def test_an_unknown_kind_and_a_file_without_a_sidecar_stay(studio: Studio) -> None:
    unknown, orphaned = studio.asset_of("track"), studio.asset_of("loudnorm")
    sidecar = unknown.with_suffix(".json")
    sidecar.write_text(json.dumps(json.loads(sidecar.read_text()) | {"kind": "hand-made"}))
    orphaned.with_suffix(".json").unlink()
    studio.publish()
    studio.reap()
    assert unknown.exists() and orphaned.exists()
    assert not studio.asset_of("encode").exists()


@pytest.mark.parametrize(
    "stage", [Stage.AUDIO_GENERATED, Stage.AUTOMATICALLY_CHECKED, Stage.HUMAN_APPROVED]
)
def test_a_scene_in_work_keeps_its_tree_and_what_it_was_made_from(
    studio: Studio, stage: Stage
) -> None:
    """Published once, and rendered differently since: its QA still has to read the new mix."""

    studio.publish()
    studio.at(stage)
    files = {path for path in studio.root.rglob("*.wav")}
    assert studio.reap()["bytes"] == 0
    assert {path for path in studio.root.rglob("*.wav")} == files


def test_a_published_scene_with_another_master_is_still_in_work(studio: Studio) -> None:
    studio.publish()
    provenance = next(studio.repo.rglob("*.json"))
    published = json.loads(provenance.read_text())
    provenance.write_text(json.dumps(published | {"master_audio_sha256": "a" * 64}))
    files = {path for path in studio.root.rglob("*.wav")}
    report = studio.reap()
    # Counted in files too: a clone that goes frees no bytes, so bytes alone could hide a loss.
    assert report["bytes"] == 0 and not any(row["items"] for row in report["parts"])
    assert {path for path in studio.root.rglob("*.wav")} == files


def test_a_newer_draft_does_not_protect_the_published_take_under_it(studio: Studio) -> None:
    studio.publish()
    newer = studio.scene.model_copy(update={"title": Bilingual(en="Take 2", ru="Дубль")})
    studio.store.revise_scene(studio.project.id, newer)
    fresh = render(newer, studio.root)
    studio.reap()
    assert not (studio.directory / "stems").exists() and (studio.directory / "master.wav").exists()
    assert (fresh.directory / "stems").exists() and (fresh.directory / "qa.wav").exists()
    # Both revisions were mixed from the same assets, and the draft still needs them.
    assert studio.asset_of("track").exists()


def test_a_tree_whose_take_is_gone_stays_and_is_reported(studio: Studio) -> None:
    take, paced = studio.asset_of("synth"), studio.asset_of("pace")
    take.unlink()
    studio.publish()
    usage = disk_usage(studio.store, studio.repo, 2)
    assert usage["irreplaceable"] == [
        {
            "scene_sha256": studio.scene.sha256(),
            "reason": "a take it was mixed from is gone",
        }
    ]
    assert studio.reap()["bytes"] == 0
    assert (studio.directory / "stems").exists() and paced.exists()

    # Without its tree, the re-timed copy is still all that is left of that take.
    (studio.directory / "render.json").unlink()
    studio.reap()
    assert paced.exists() and not studio.asset_of("track").exists()


def crashed(root: Path, name: str, age_s: float) -> Path:
    folder = root / name
    folder.mkdir()
    (folder / "node.wav").write_bytes(b"\1" * 5000)
    for path in (folder / "node.wav", folder):
        os.utime(path, (time.time() - age_s,) * 2)
    return folder


def test_a_crashed_renders_folder_goes_after_a_day(studio: Studio) -> None:
    old = crashed(studio.root, "scene-render-old", 25 * 3600)
    recent = crashed(studio.root, "scene-render-recent", 23 * 3600)
    assert part(studio.reap(), "leftovers")["items"] == 1
    assert not old.exists() and recent.exists()


def test_nothing_is_removed_while_a_render_is_in_progress(studio: Studio) -> None:
    studio.publish()
    with writing_nodes(studio.root), pytest.raises(StoreBusy):
        studio.reap()
    # An engine that started before the lock existed holds none, and its work folder gives it away.
    folder = crashed(studio.root, "scene-render-live", 60)
    with pytest.raises(StoreBusy):
        studio.reap()
    assert (studio.directory / "stems").exists() and studio.asset_of("track").exists()

    os.utime(folder / "node.wav", (time.time() - 7200,) * 2)
    os.utime(folder, (time.time() - 7200,) * 2)
    assert part(studio.reap(), "finished-renders")["items"] == 1


def test_a_render_holds_the_store_from_its_first_take_to_its_manifest(studio: Studio) -> None:
    refused: list[str] = []

    class Interrupting(FakeSpeech):
        def generate(self, request: Any, target: Path) -> Any:
            for folder in studio.root.glob("scene-render-*"):
                os.utime(folder, (time.time() - 7200,) * 2)
            with pytest.raises(StoreBusy):
                studio.reap()
            refused.append(request.text)
            return super().generate(request, target)

    script = [
        row.model_copy(update={"display_text": row.display_text + " Danke."})
        for row in studio.scene.script
    ]
    rewritten: Scene = studio.scene.model_copy(update={"script": script})
    render_scene(
        rewritten, studio.root, speech_engines={"fake": Interrupting()}, sound_engine=FakeSound()
    )
    assert len(refused) == len(script)


@pytest.mark.skipif(sys.platform != "darwin", reason="clones are APFS's")
def test_a_shared_file_is_counted_once_and_freed_with_its_last_copy(tmp_path: Path) -> None:
    source, copy, other = tmp_path / "a", tmp_path / "b", tmp_path / "c"
    source.write_bytes(os.urandom(1_000_000))
    other.write_bytes(os.urandom(400_000))
    size, small = source.stat().st_blocks * 512, other.stat().st_blocks * 512
    place_copy(source, copy)
    assert occupied([[source], [copy, other]]) == [size, small]
    assert freed([[source]]) == [0]
    assert freed([[source], [copy, other]]) == [size, small]


def test_a_file_that_vanishes_while_it_is_measured_counts_as_nothing(
    studio: Studio, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A render puts its files in place under a temporary name, and a report may run beside it."""

    gone = studio.root / "assets" / "node.1.partial"
    monkeypatch.setattr(
        "listening_studio.library.files_under", lambda path: [*files_under(path), gone]
    )
    assert disk_usage(studio.store, studio.repo, 2)["renders"] == 1

    folder = crashed(studio.root, "scene-render-live", 7200)
    (folder / "ended").symlink_to(gone)
    with pytest.raises(StoreBusy):
        studio.reap()


def test_the_verb_lists_every_category_and_removes_nothing_without_yes(
    studio: Studio, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(scene_cli, "Store", lambda: studio.store)
    studio.publish()
    command = ["reap", "--repo", str(studio.repo)]
    report = flat(RUNNER.invoke(scene_cli.app, command).output)
    for name in ("old-renders", "finished-renders", "working-assets", "leftovers"):
        assert name in report
    assert "repeat with --yes" in report and (studio.directory / "stems").exists()

    with writing_nodes(studio.root):
        busy = RUNNER.invoke(scene_cli.app, [*command, "--yes"])
    assert busy.exit_code != 0 and "a render is in progress" in flat(busy.output)
    assert (studio.directory / "stems").exists()

    assert "freed" in RUNNER.invoke(scene_cli.app, [*command, "--yes"]).output
    assert not (studio.directory / "stems").exists()


def test_a_cleaned_render_says_what_is_gone(studio: Studio) -> None:
    studio.publish()
    studio.reap()
    http = TestClient(app(studio.store, studio.repo, token="test"))
    base = f"/api/scenes/{studio.scene.slug}"

    row = http.get(base, headers=AUTH).json()["renders"][0]
    assert row["has_master"] and len(row["timeline"]) == 5
    assert {item["kind"] for item in row["artifacts"] if item["on_disk"]} == {"master", "publish"}

    peaks = http.get(f"{base}/renders/natural/peaks", headers=AUTH)
    assert peaks.status_code == 200 and peaks.json()["tracks"] == [] and peaks.json()["master"]
    assert not list(studio.directory.glob("peaks-*"))

    stem = http.get(f"{base}/renders/natural/artifact/stems/line-1.wav", headers=AUTH)
    assert stem.status_code == 404 and "re-rendering" in stem.json()["detail"]
    with writing_nodes(studio.root):
        busy = http.post("/api/library/reap", json={}, headers=AUTH)
    assert busy.status_code == 409

    with pytest.raises(ValueError, match="re-render the scene"):
        scene_qa(studio.scene, studio.directory, transcribe_fn=lambda _path: "")


def test_archive_and_fork_keep_history_and_drop_signatures(tmp_path: Path) -> None:
    store = Store(tmp_path / "studio" / "db.sqlite3")
    repo = tmp_path / "repo"
    (repo / "data").mkdir(parents=True)
    (repo / "data" / "listening-plan.yaml").write_text("version: 1\nunits: []\n")
    revisions(store, "ls-cafe-01", 2)
    origin = store.get_scene_by_slug("ls-cafe-01")
    assert origin
    store.transition_scene(origin[0].id, Stage.DRAFT, Stage.VALIDATED)
    http = TestClient(app(store, repo, token="test"))

    archived = http.post("/api/scenes/ls-cafe-01/archive", json={"archived": True}, headers=AUTH)
    assert archived.json() == {"slug": "ls-cafe-01", "archived": True}
    row = next(row for row in http.get("/api/scenes", headers=AUTH).json())
    assert row["archived"] is True
    assert row["revision"] == 2

    forked = http.post("/api/scenes/ls-cafe-01/fork", json={"slug": "ls-cafe-02"}, headers=AUTH)
    assert forked.status_code == 201, forked.text
    assert forked.json() == {"slug": "ls-cafe-02", "forked_from": "ls-cafe-01@2", "stage": "draft"}
    copy = store.get_scene_by_slug("ls-cafe-02")
    assert copy and copy[1].number == 1 and copy[2].title == origin[2].title
    assert copy[0].archived_at is None

    taken = http.post("/api/scenes/ls-cafe-01/fork", json={"slug": "ls-cafe-02"}, headers=AUTH)
    assert taken.status_code == 409
    malformed = http.post("/api/scenes/ls-cafe-01/fork", json={"slug": "Kein Slug"}, headers=AUTH)
    assert malformed.status_code == 422

    # A fork is owned by no plan entry, so the registry lists it as a studio row of its own.
    registry = http.get("/api/registry", headers=AUTH).json()
    studio = {row["id"]: row for row in registry["rows"] if row["kind"] == "scene"}
    assert set(studio) == {"ls-cafe-01", "ls-cafe-02"}
    assert studio["ls-cafe-02"]["project"]["forked_from"] == "ls-cafe-01@2"
    assert studio["ls-cafe-01"]["project"]["archived"] is True
    assert "Take 2" not in studio["ls-cafe-02"]["text"] and studio["ls-cafe-02"]["text"]

    unarchived = http.post("/api/scenes/ls-cafe-01/archive", json={"archived": False}, headers=AUTH)
    assert unarchived.json()["archived"] is False

    usage = http.get("/api/library/disk?keep=1", headers=AUTH).json()
    assert usage["renders"] == 2 and part(usage["reapable"], "old-renders")["items"] == 1
    assert http.post("/api/library/reap", json={"keep": 0}, headers=AUTH).status_code == 422
    assert http.post("/api/library/reap", json={"keep": 1}, headers=AUTH).json()["bytes"] > 0
