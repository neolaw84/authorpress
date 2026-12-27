"""SHA-256 content-addressed build manifest for incremental delta builds."""

from __future__ import annotations

import hashlib
import json
from dataclasses import asdict, dataclass, field
from pathlib import Path

from .. import __version__


def sha256_bytes(data: bytes) -> str:
    """Return prefixed SHA-256 digest of bytes."""
    return "sha256:" + hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    """Return prefixed SHA-256 digest of a file using streaming reads."""
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return "sha256:" + h.hexdigest()


@dataclass(slots=True)
class PageRecord:
    """Recorded build fingerprint for a single generated output file."""

    input_hash: str
    output_hash: str
    deps: list[str] = field(default_factory=list)


@dataclass(slots=True)
class MediaRecord:
    """Recorded source & output fingerprint for a static media asset."""

    source_path: str
    source_hash: str
    output_hash: str
    exif_stripped: bool = True


@dataclass
class BuildManifest:
    """Persistent incremental build state stored in .authorpress-cache/manifest.json."""

    schema_version: int = 1
    engine_version: str = __version__
    global_hashes: dict[str, str] = field(default_factory=dict)
    pages: dict[str, PageRecord] = field(default_factory=dict)
    media: dict[str, MediaRecord] = field(default_factory=dict)

    @classmethod
    def load(cls, cache_dir: Path) -> BuildManifest:
        """Load manifest from cache_dir/manifest.json or return an empty manifest."""
        manifest_path = cache_dir / "manifest.json"
        if not manifest_path.exists():
            return cls()
        try:
            raw = json.loads(manifest_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return cls()
        if not isinstance(raw, dict) or raw.get("schema_version") != 1:
            return cls()
        if raw.get("engine_version") != __version__:
            # Engine upgraded: force fresh page evaluation while keeping media hashes safe
            pages: dict[str, PageRecord] = {}
        else:
            pages = {
                k: PageRecord(**v)
                for k, v in raw.get("pages", {}).items()
                if isinstance(v, dict)
            }
        media = {
            k: MediaRecord(**v)
            for k, v in raw.get("media", {}).items()
            if isinstance(v, dict)
        }
        return cls(
            schema_version=1,
            engine_version=__version__,
            global_hashes=dict(raw.get("global_hashes", {})),
            pages=pages,
            media=media,
        )

    def save(self, cache_dir: Path) -> Path:
        """Persist manifest atomically to cache_dir/manifest.json."""
        cache_dir.mkdir(parents=True, exist_ok=True)
        manifest_path = cache_dir / "manifest.json"
        payload = {
            "schema_version": self.schema_version,
            "engine_version": self.engine_version,
            "global_hashes": self.global_hashes,
            "pages": {k: asdict(v) for k, v in sorted(self.pages.items())},
            "media": {k: asdict(v) for k, v in sorted(self.media.items())},
        }
        manifest_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        return manifest_path
