"""Tests for strict no-overwrite media sync and EXIF metadata stripping."""

from __future__ import annotations

import io
from pathlib import Path

import pytest
from PIL import Image

from authorpress.delta import BuildManifest, ChangedFilesReport, has_exif_metadata, sync_media_file
from authorpress.delta.media import ExifPolicyError


def _make_jpeg_with_exif(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGB", (32, 32), color=(180, 90, 40))
    exif = Image.Exif()
    exif[0x010F] = "SecretCameraMake"
    exif[0x013B] = "Real Author Name"
    img.save(path, format="JPEG", exif=exif.tobytes())


def test_sync_media_strips_exif_and_never_overwrites_unchanged_image(tmp_path: Path) -> None:
    src = tmp_path / "assets" / "images" / "cover.jpg"
    _make_jpeg_with_exif(src)
    assert has_exif_metadata(src) is True

    dist_dir = tmp_path / "dist"
    dst = dist_dir / "assets" / "images" / "cover.jpg"
    cache_dir = tmp_path / ".authorpress-cache"
    manifest = BuildManifest.load(cache_dir)
    report1 = ChangedFilesReport()

    status1 = sync_media_file(src, dst, dist_dir, manifest, strip_exif=True, report=report1)
    assert status1 == "written"
    assert dst.exists()
    assert has_exif_metadata(dst) is False
    assert report1.added == ["assets/images/cover.jpg"]
    manifest.save(cache_dir)

    mtime_before = dst.stat().st_mtime_ns
    inode_before = dst.stat().st_ino

    # Second run: manifest hit skips file completely without touching mtime or inode
    manifest2 = BuildManifest.load(cache_dir)
    report2 = ChangedFilesReport()
    status2 = sync_media_file(src, dst, dist_dir, manifest2, strip_exif=True, report=report2)
    assert status2 == "skipped"
    assert report2.skipped == ["assets/images/cover.jpg"]
    assert dst.stat().st_mtime_ns == mtime_before
    assert dst.stat().st_ino == inode_before

    # Third run: even if manifest cache is deleted (cold cache), Layer 2 hash check skips overwrite!
    report3 = ChangedFilesReport()
    cold_manifest = BuildManifest()
    status3 = sync_media_file(src, dst, dist_dir, cold_manifest, strip_exif=True, report=report3)
    assert status3 == "skipped"
    assert dst.stat().st_mtime_ns == mtime_before


def test_strict_exif_raises_when_source_has_exif(tmp_path: Path) -> None:
    src = tmp_path / "assets" / "images" / "leak.jpg"
    _make_jpeg_with_exif(src)
    dist_dir = tmp_path / "dist"
    dst = dist_dir / "assets" / "images" / "leak.jpg"

    with pytest.raises(ExifPolicyError, match="OPSEC strict_exif violation"):
        sync_media_file(src, dst, dist_dir, BuildManifest(), strict_exif=True)


def test_png_and_svg_media_handling(tmp_path: Path) -> None:
    png_src = tmp_path / "assets" / "diagram.png"
    png_src.parent.mkdir(parents=True)
    img = Image.new("RGBA", (16, 16), color=(10, 20, 30, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    png_src.write_bytes(buf.getvalue())

    svg_src = tmp_path / "assets" / "icon.svg"
    svg_src.write_text("<svg viewBox='0 0 10 10'></svg>", encoding="utf-8")

    dist_dir = tmp_path / "dist"
    manifest = BuildManifest()
    png_res = sync_media_file(png_src, dist_dir / "assets/diagram.png", dist_dir, manifest)
    assert png_res == "written"
    assert sync_media_file(svg_src, dist_dir / "assets/icon.svg", dist_dir, manifest) == "written"
    assert has_exif_metadata(svg_src) is False
