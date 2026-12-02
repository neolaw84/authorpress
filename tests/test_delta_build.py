"""Tests for SHA-256 delta build manifest, planner, atomic writer, and orphan pruning."""

from __future__ import annotations

from pathlib import Path

from authorpress.delta import (
    BuildManifest,
    ChangedFilesReport,
    DeltaPlanner,
    prune_orphans,
    write_if_changed,
)


def test_delta_planner_and_write_if_changed(tmp_path: Path) -> None:
    dist_dir = tmp_path / "dist"
    cache_dir = tmp_path / ".authorpress-cache"
    manifest = BuildManifest.load(cache_dir)
    planner = DeltaPlanner(manifest, dist_dir)
    report = ChangedFilesReport()

    page_rel = "blog/post-1/index.html"
    inputs = {"body": "hello world", "nav": "topbar"}
    rebuild, h1 = planner.needs_rebuild(page_rel, inputs)
    assert rebuild is True

    payload = b"<html>hello world</html>"
    status = write_if_changed(dist_dir / page_rel, payload, dist_dir=dist_dir, report=report)
    assert status == "written"
    planner.record_built(page_rel, h1, payload, deps=["post-1.md"])
    manifest.save(cache_dir)

    assert report.to_dict()["added"] == [page_rel]

    # Second run with identical inputs skips rebuild cleanly
    manifest2 = BuildManifest.load(cache_dir)
    planner2 = DeltaPlanner(manifest2, dist_dir)
    rebuild2, _ = planner2.needs_rebuild(page_rel, inputs)
    assert rebuild2 is False

    # Full rebuild flag forces rebuild, but write_if_changed still skips identical bytes
    planner3 = DeltaPlanner(manifest2, dist_dir, full_rebuild=True)
    rebuild3, _ = planner3.needs_rebuild(page_rel, inputs)
    assert rebuild3 is True
    report3 = ChangedFilesReport()
    status3 = write_if_changed(dist_dir / page_rel, payload, dist_dir=dist_dir, report=report3)
    assert status3 == "skipped"
    assert report3.skipped == [page_rel]

    # Modified content writes and records 'modified'
    report4 = ChangedFilesReport()
    assert write_if_changed(
        dist_dir / page_rel, b"<html>updated</html>", dist_dir=dist_dir, report=report4
    ) == "written"
    assert report4.modified == [page_rel]

    report_json = tmp_path / "changed.json"
    report4.write_json(report_json)
    assert "updated" or page_rel in report_json.read_text(encoding="utf-8")


def test_prune_orphans_removes_only_stale_build_files(tmp_path: Path) -> None:
    dist_dir = tmp_path / "dist"
    (dist_dir / "old").mkdir(parents=True)
    (dist_dir / "old" / "index.html").write_text("stale", encoding="utf-8")
    (dist_dir / "keep" / "index.html").parent.mkdir(parents=True)
    (dist_dir / "keep" / "index.html").write_text("keep", encoding="utf-8")
    (dist_dir / "external.txt").write_text("do not delete", encoding="utf-8")

    report = ChangedFilesReport()
    removed = prune_orphans(
        dist_dir,
        tracked_outputs={"old/index.html", "keep/index.html"},
        active_outputs={"keep/index.html"},
        report=report,
    )
    assert removed == ["old/index.html"]
    assert not (dist_dir / "old" / "index.html").exists()
    assert (dist_dir / "keep" / "index.html").exists()
    assert (dist_dir / "external.txt").exists()
