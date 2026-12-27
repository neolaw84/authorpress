"""Atomic file writers, changed-file reporting, and orphan pruning."""

from __future__ import annotations

import json
import os
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from .manifest import sha256_bytes, sha256_file


@dataclass
class ChangedFilesReport:
    """Summary of files added, modified, deleted, or skipped during a build."""

    added: list[str] = field(default_factory=list)
    modified: list[str] = field(default_factory=list)
    deleted: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, list[str]]:
        """Serialize report into deterministic sorted lists."""
        return {
            "added": sorted(self.added),
            "modified": sorted(self.modified),
            "deleted": sorted(self.deleted),
            "skipped": sorted(self.skipped),
        }

    def write_json(self, path: Path) -> None:
        """Write changed-files report JSON for surgical CDN cache purges."""
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(self.to_dict(), indent=2), encoding="utf-8")


def atomic_write_bytes(path: Path, data: bytes) -> None:
    """Write bytes atomically via a temporary file in the target directory."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".ap_tmp_", dir=str(path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        for attempt in range(3):
            try:
                os.replace(tmp_path, path)
                return
            except PermissionError:
                if attempt == 2:
                    raise
                time.sleep(0.05)
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass


def write_if_changed(
    path: Path,
    content: bytes | str,
    *,
    dist_dir: Path | None = None,
    report: ChangedFilesReport | None = None,
) -> Literal["skipped", "written"]:
    """Write content only if destination is missing or has a different SHA-256 digest."""
    data = content.encode("utf-8") if isinstance(content, str) else content
    new_hash = sha256_bytes(data)
    rel = path.relative_to(dist_dir).as_posix() if dist_dir else path.as_posix()

    existed = path.exists()
    if existed and sha256_file(path) == new_hash:
        if report is not None:
            report.skipped.append(rel)
        return "skipped"

    atomic_write_bytes(path, data)
    if report is not None:
        if existed:
            report.modified.append(rel)
        else:
            report.added.append(rel)
    return "written"


def prune_orphans(
    dist_dir: Path,
    tracked_outputs: set[str],
    active_outputs: set[str],
    report: ChangedFilesReport | None = None,
) -> list[str]:
    """Delete stale build-owned files that are no longer part of active_outputs."""
    removed: list[str] = []
    stale = sorted(tracked_outputs - active_outputs)
    for rel in stale:
        target = dist_dir / rel
        if target.exists() and target.is_file():
            target.unlink()
            removed.append(rel)
            if report is not None:
                report.deleted.append(rel)
    return removed
