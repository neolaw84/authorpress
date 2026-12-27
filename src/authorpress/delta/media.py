"""Non-destructive media asset sync with Pillow EXIF/IPTC/XMP scrubbing."""

from __future__ import annotations

import io
from pathlib import Path
from typing import Literal

from PIL import Image, ImageOps

from .manifest import BuildManifest, MediaRecord, sha256_bytes, sha256_file
from .writer import ChangedFilesReport, atomic_write_bytes

_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


class ExifPolicyError(ValueError):
    """Raised when strict_exif=True and an image contains embedded EXIF/metadata."""


def is_strip_supported_image(path: Path) -> bool:
    """Return True if path is a raster image format supported for metadata stripping."""
    return path.suffix.lower() in _IMAGE_EXTS


def has_exif_metadata(source: Path | bytes) -> bool:
    """Inspect whether an image contains EXIF or non-trivial metadata tags."""
    if isinstance(source, bytes):
        buf = io.BytesIO(source)
        img_ctx = Image.open(buf)
    else:
        if not is_strip_supported_image(source):
            return False
        img_ctx = Image.open(source)

    with img_ctx as img:
        exif = img.getexif()
        if exif and len(exif) > 0:
            return True
        raw_exif = img.info.get("exif")
        if raw_exif:
            return True
        if img.info.get("XML:com.adobe.xmp"):
            return True
    return False


def strip_image_metadata(src: Path) -> bytes:
    """Re-encode JPEG/PNG/WebP image without EXIF, IPTC, XMP, or comment chunks."""
    ext = src.suffix.lower()
    if ext not in _IMAGE_EXTS:
        return src.read_bytes()

    with Image.open(src) as raw_img:
        transposed = ImageOps.exif_transpose(raw_img)
        out = io.BytesIO()
        if ext in {".jpg", ".jpeg"}:
            clean_img = (
                transposed.convert("RGB") if transposed.mode not in {"RGB", "L"} else transposed
            )
            clean_img.save(out, format="JPEG", quality=92, optimize=True)
        elif ext == ".png":
            clean_img = transposed.copy()
            clean_img.info.clear()
            clean_img.save(out, format="PNG", optimize=True)
        else:  # .webp
            clean_img = transposed.copy()
            clean_img.save(out, format="WEBP", quality=90)
        return out.getvalue()


def sync_media_file(
    src: Path,
    dst: Path,
    dist_dir: Path,
    manifest: BuildManifest,
    *,
    strip_exif: bool = True,
    strict_exif: bool = False,
    report: ChangedFilesReport | None = None,
) -> Literal["skipped", "written"]:
    """
    Sync a media asset to dist_dir without ever overwriting unchanged existing files.
    Dual-guarded by both manifest source_hash and destination SHA-256 on disk.
    """
    src_hash = sha256_file(src)
    rel_key = dst.relative_to(dist_dir).as_posix()
    record = manifest.media.get(rel_key)

    # Layer 1 guard: manifest matches source_hash and file already exists on disk -> skip!
    if record and record.source_hash == src_hash and dst.exists():
        if report is not None:
            report.skipped.append(rel_key)
        return "skipped"

    is_raster = is_strip_supported_image(src)
    if strict_exif and is_raster and has_exif_metadata(src):
        raise ExifPolicyError(f"OPSEC strict_exif violation: metadata found in {src}")

    if strip_exif and is_raster:
        processed_bytes = strip_image_metadata(src)
        stripped_flag = True
    else:
        processed_bytes = src.read_bytes()
        stripped_flag = False

    out_hash = sha256_bytes(processed_bytes)

    # Layer 2 guard: even on cold cache, never overwrite identical destination bytes
    existed = dst.exists()
    if existed and sha256_file(dst) == out_hash:
        manifest.media[rel_key] = MediaRecord(
            source_path=src.as_posix(),
            source_hash=src_hash,
            output_hash=out_hash,
            exif_stripped=stripped_flag,
        )
        if report is not None:
            report.skipped.append(rel_key)
        return "skipped"

    atomic_write_bytes(dst, processed_bytes)
    manifest.media[rel_key] = MediaRecord(
        source_path=src.as_posix(),
        source_hash=src_hash,
        output_hash=out_hash,
        exif_stripped=stripped_flag,
    )
    if report is not None:
        if existed:
            report.modified.append(rel_key)
        else:
            report.added.append(rel_key)
    return "written"
