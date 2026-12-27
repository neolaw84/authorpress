"""Dependency graph & selective dirty-node planner for incremental builds."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

from .manifest import BuildManifest, PageRecord, sha256_bytes


def compute_composite_hash(parts: dict[str, Any]) -> str:
    """Deterministically hash a structured dictionary of build inputs."""
    canonical = json.dumps(parts, sort_keys=True, ensure_ascii=False, default=str).encode("utf-8")
    return "sha256:" + hashlib.sha256(canonical).hexdigest()


class DeltaPlanner:
    """Evaluates whether an output page can be skipped or must be rebuilt."""

    def __init__(
        self,
        manifest: BuildManifest,
        dist_dir: Path,
        *,
        full_rebuild: bool = False,
    ) -> None:
        self.manifest = manifest
        self.dist_dir = dist_dir
        self.full_rebuild = full_rebuild
        self.active_outputs: set[str] = set()

    def needs_rebuild(self, rel_output: str, input_parts: dict[str, Any]) -> tuple[bool, str]:
        """Return (should_rebuild, composite_input_hash) for a target output path."""
        self.active_outputs.add(rel_output)
        input_hash = compute_composite_hash(input_parts)
        if self.full_rebuild:
            return True, input_hash

        dest = self.dist_dir / rel_output
        record = self.manifest.pages.get(rel_output)
        if record and record.input_hash == input_hash and dest.exists():
            return False, input_hash
        return True, input_hash

    def record_built(
        self,
        rel_output: str,
        input_hash: str,
        output_bytes: bytes,
        deps: list[str] | None = None,
    ) -> None:
        """Record a compiled page output in the build manifest."""
        self.manifest.pages[rel_output] = PageRecord(
            input_hash=input_hash,
            output_hash=sha256_bytes(output_bytes),
            deps=deps or [],
        )
