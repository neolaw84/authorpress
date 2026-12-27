"""Serialized story loader, publish-date gating, and 3-anchor resolver."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

import yaml

from ..config.models import SerialCollectionConfig
from .frontmatter import (
    ChapterMeta,
    FrontMatterError,
    SerialMeta,
    VolumeMeta,
    get_zone,
    normalize_datetime,
    parse_frontmatter,
    validate_model,
)


@dataclass(slots=True)
class SerialChapter:
    """A single published chapter inside a serialized volume."""

    slug: str
    number: int
    title: str
    volume_slug: str
    volume_number: int
    volume_title: str
    url: str
    source_path: Path
    body_md: str
    publish_date: datetime | None = None
    author_note: str = ""
    author_note_position: str = "top"
    summary: str = ""
    global_index: int = 0
    prev_chapter: SerialChapter | None = None
    next_chapter: SerialChapter | None = None
    is_volume_transition: bool = False


@dataclass(slots=True)
class SerialVolume:
    """A volume grouping ordered chapters."""

    slug: str
    number: int
    title: str
    subtitle: str = ""
    synopsis: str = ""
    status: str = "ongoing"
    chapters: list[SerialChapter] = field(default_factory=list)


@dataclass(slots=True)
class SerialWork:
    """Resolved serialized story with volumes, timeline, and 3 mandatory anchors."""

    id: str
    title: str
    subtitle: str
    synopsis: str
    badge: str
    url: str
    url_prefix: str
    status: str
    schedule: str
    cover_type: str
    cover_image: str
    stamp: str
    tags: list[str]
    rss: bool
    source_dir: Path
    volumes: list[SerialVolume] = field(default_factory=list)
    timeline: list[SerialChapter] = field(default_factory=list)
    entry_chapter: SerialChapter | None = None
    current_volume: SerialVolume | None = None
    current_volume_start: SerialChapter | None = None
    latest_chapter: SerialChapter | None = None


def _extract_leading_int(name: str, fallback: int) -> int:
    match = re.search(r"(\d+)", name)
    return int(match.group(1)) if match else fallback


def _load_yaml_dict(path: Path) -> dict:
    raw = path.read_text(encoding="utf-8")
    try:
        parsed = yaml.safe_load(raw)
    except yaml.YAMLError as exc:
        raise FrontMatterError(f"Invalid YAML in {path}: {exc}") from exc
    if parsed is None:
        return {}
    if not isinstance(parsed, dict):
        raise FrontMatterError(f"Expected mapping in {path}, got {type(parsed).__name__}.")
    return parsed


def load_serial(
    cfg: SerialCollectionConfig,
    site_root: Path,
    tz_name: str = "UTC",
    *,
    now: datetime | None = None,
    include_future: bool = False,
    base_url: str = "/",
    skipped_drafts: list[str] | None = None,
    skipped_future: list[str] | None = None,
) -> SerialWork | None:
    """Load, filter, sort, and resolve anchors for a serialized story."""
    serial_dir = site_root / cfg.source_dir
    if not serial_dir.exists():
        raise FileNotFoundError(f"Serial source directory not found: {serial_dir}")

    zone = get_zone(tz_name)
    effective_now = now.astimezone(zone) if now else datetime.now(zone)

    serial_yaml_path = serial_dir / "serial.yaml"
    serial_meta = SerialMeta()
    if serial_yaml_path.exists():
        serial_meta = validate_model(
            SerialMeta, _load_yaml_dict(serial_yaml_path), serial_yaml_path
        )
    if serial_meta.publish_status == "draft":
        if skipped_drafts is not None:
            target = serial_yaml_path if serial_yaml_path.exists() else serial_dir
            skipped_drafts.append(target.relative_to(site_root).as_posix())
        return None

    title = serial_meta.title or cfg.title
    subtitle = serial_meta.subtitle or cfg.subtitle
    status = serial_meta.status or cfg.status
    schedule = serial_meta.schedule or cfg.schedule
    target_current_vol = serial_meta.current_volume or cfg.current_volume
    latest_strategy = serial_meta.latest_strategy or cfg.latest_strategy

    prefix = base_url.rstrip("/") + cfg.url_prefix

    # Discover volume directories
    vol_dirs = sorted(
        [d for d in serial_dir.iterdir() if d.is_dir() and not d.name.startswith((".", "_"))]
    )
    volumes_raw: list[SerialVolume] = []

    for idx, v_dir in enumerate(vol_dirs, start=1):
        vol_yaml = v_dir / "volume.yaml"
        if vol_yaml.exists():
            v_meta = validate_model(VolumeMeta, _load_yaml_dict(vol_yaml), vol_yaml)
            if v_meta.publish_status == "draft":
                if skipped_drafts is not None:
                    skipped_drafts.append(vol_yaml.relative_to(site_root).as_posix())
                continue
            v_num = v_meta.number
            v_title = v_meta.title
            v_sub = v_meta.subtitle
            v_syn = v_meta.synopsis
            v_status = v_meta.status
        else:
            v_num = _extract_leading_int(v_dir.name, idx)
            v_title = f"Volume {v_num}"
            v_sub = ""
            v_syn = ""
            v_status = "ongoing"

        ch_files = sorted(v_dir.glob("*.md"))
        chapters: list[SerialChapter] = []
        for ch_idx, ch_path in enumerate(ch_files, start=1):
            if ch_path.name.startswith((".", "_")):
                continue
            fm_dict, body = parse_frontmatter(ch_path.read_text(encoding="utf-8"), ch_path)
            ch_meta = validate_model(ChapterMeta, fm_dict, ch_path)
            if ch_meta.publish_status == "draft":
                if skipped_drafts is not None:
                    skipped_drafts.append(ch_path.relative_to(site_root).as_posix())
                continue

            pub_dt: datetime | None = None
            if ch_meta.publish_date is not None:
                pub_dt = normalize_datetime(ch_meta.publish_date, tz_name)
                if not include_future and pub_dt > effective_now:
                    if skipped_future is not None:
                        skipped_future.append(ch_path.relative_to(site_root).as_posix())
                    continue

            ch_num = ch_meta.number if ch_meta.number is not None else _extract_leading_int(
                ch_path.stem, ch_idx
            )
            ch_slug = ch_path.stem
            ch_url = f"{prefix}{v_dir.name}/{ch_slug}/"
            chapters.append(
                SerialChapter(
                    slug=ch_slug,
                    number=ch_num,
                    title=ch_meta.title,
                    volume_slug=v_dir.name,
                    volume_number=v_num,
                    volume_title=v_title,
                    url=ch_url,
                    source_path=ch_path,
                    body_md=body,
                    publish_date=pub_dt,
                    author_note=ch_meta.author_note,
                    author_note_position=ch_meta.author_note_position,
                    summary=ch_meta.summary,
                )
            )

        chapters.sort(key=lambda c: (c.number, c.slug))
        if chapters:
            volumes_raw.append(
                SerialVolume(
                    slug=v_dir.name,
                    number=v_num,
                    title=v_title,
                    subtitle=v_sub,
                    synopsis=v_syn,
                    status=v_status,
                    chapters=chapters,
                )
            )

    volumes_raw.sort(key=lambda v: (v.number, v.slug))

    # Build global flat reading timeline & cross-volume Prev/Next links
    timeline: list[SerialChapter] = []
    for vol in volumes_raw:
        for ch in vol.chapters:
            ch.global_index = len(timeline)
            if timeline:
                prev_ch = timeline[-1]
                ch.prev_chapter = prev_ch
                prev_ch.next_chapter = ch
                ch.is_volume_transition = prev_ch.volume_number != ch.volume_number
            timeline.append(ch)

    entry_chapter = timeline[0] if timeline else None
    current_volume: SerialVolume | None = None
    if volumes_raw:
        if target_current_vol and target_current_vol != "auto":
            for vol in volumes_raw:
                if vol.slug == target_current_vol or str(vol.number) == str(target_current_vol):
                    current_volume = vol
                    break
        if current_volume is None:
            current_volume = volumes_raw[-1]

    current_volume_start = current_volume.chapters[0] if current_volume else None

    latest_chapter: SerialChapter | None = None
    if timeline:
        if latest_strategy == "date":
            epoch_min = datetime(1970, 1, 1, tzinfo=zone)
            latest_chapter = max(
                timeline, key=lambda c: (c.publish_date or epoch_min, c.global_index)
            )
        else:
            latest_chapter = timeline[-1]

    return SerialWork(
        id=cfg.id,
        title=title,
        subtitle=subtitle,
        synopsis=serial_meta.synopsis or subtitle,
        badge=serial_meta.badge,
        url=prefix,
        url_prefix=cfg.url_prefix,
        status=status,
        schedule=schedule,
        cover_type=serial_meta.cover_type,
        cover_image=serial_meta.cover_image,
        stamp=serial_meta.stamp,
        tags=serial_meta.tags,
        rss=cfg.rss,
        source_dir=serial_dir,
        volumes=volumes_raw,
        timeline=timeline,
        entry_chapter=entry_chapter,
        current_volume=current_volume,
        current_volume_start=current_volume_start,
        latest_chapter=latest_chapter,
    )
