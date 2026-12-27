"""Tests for serialized story loading, publish_date gating, and 3-anchor resolution."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

import pytest

from authorpress.config.models import SerialCollectionConfig
from authorpress.content.serial import load_serial


def _write_chapter(
    path: Path, title: str, number: int, pub_date: str, publish_status: str = "publish"
) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        f"""---
number: {number}
title: "{title}"
publish_date: {pub_date}
publish_status: "{publish_status}"
author_note: "Note for {title}"
---
Prose for {title}.
""",
        encoding="utf-8",
    )


def test_serial_three_anchors_and_future_gating(tmp_path: Path) -> None:
    serial_dir = tmp_path / "content" / "serials" / "ashes"
    serial_dir.mkdir(parents=True)
    (serial_dir / "serial.yaml").write_text(
        """
title: "Ashes of Meridian"
schedule: "Tuesdays & Fridays"
status: "ongoing"
""",
        encoding="utf-8",
    )
    (serial_dir / "vol-01").mkdir()
    (serial_dir / "vol-01" / "volume.yaml").write_text(
        'number: 1\ntitle: "Book I: Cold Start"\nstatus: "completed"\n', encoding="utf-8"
    )
    _write_chapter(serial_dir / "vol-01" / "ch-001.md", "Cold Start", 1, "2026-10-01")
    _write_chapter(serial_dir / "vol-01" / "ch-002.md", "Static Horizon", 2, "2026-10-04")

    (serial_dir / "vol-02").mkdir()
    (serial_dir / "vol-02" / "volume.yaml").write_text(
        'number: 2\ntitle: "Book II: Long Burn"\nstatus: "ongoing"\n', encoding="utf-8"
    )
    _write_chapter(serial_dir / "vol-02" / "ch-001.md", "Aftershock", 1, "2026-10-15")
    _write_chapter(serial_dir / "vol-02" / "ch-002.md", "Thermal Debt", 2, "2026-10-18")
    # Draft and future chapters must be excluded
    _write_chapter(
        serial_dir / "vol-02" / "ch-003.md",
        "Secret Draft",
        3,
        "2026-10-20",
        publish_status="draft",
    )
    _write_chapter(serial_dir / "vol-02" / "ch-004.md", "Future Drop", 4, "2026-12-25")

    cfg = SerialCollectionConfig(
        id="ashes",
        title="Ashes",
        source_dir="content/serials/ashes",
        url_prefix="/works/ashes/",
    )
    now = datetime(2026, 11, 1, 12, 0, tzinfo=timezone.utc)
    work = load_serial(cfg, tmp_path, "UTC", now=now)

    assert len(work.volumes) == 2
    assert len(work.timeline) == 4
    assert work.entry_chapter.title == "Cold Start"
    assert work.current_volume.number == 2
    assert work.current_volume_start.title == "Aftershock"
    assert work.latest_chapter.title == "Thermal Debt"

    # Cross-volume Prev/Next linking
    v1_last = work.timeline[1]
    v2_first = work.timeline[2]
    assert v1_last.next_chapter is v2_first
    assert v2_first.prev_chapter is v1_last
    assert v2_first.is_volume_transition is True
    assert work.timeline[1].is_volume_transition is False

    # include_future=True unlocks future chapter (still skips draft)
    work_future = load_serial(cfg, tmp_path, "UTC", now=now, include_future=True)
    assert len(work_future.timeline) == 5
    assert work_future.latest_chapter.title == "Future Drop"


def test_serial_explicit_current_volume_and_date_latest_strategy(tmp_path: Path) -> None:
    serial_dir = tmp_path / "serial"
    (serial_dir / "vol-01").mkdir(parents=True)
    (serial_dir / "vol-02").mkdir(parents=True)
    _write_chapter(serial_dir / "vol-01" / "ch-001.md", "V1C1", 1, "2026-09-01")
    _write_chapter(serial_dir / "vol-02" / "ch-001.md", "V2C1", 1, "2026-09-05")
    # Out-of-order bonus chapter with newer date
    _write_chapter(serial_dir / "vol-01" / "ch-099.md", "V1 Bonus", 99, "2026-10-01")

    cfg = SerialCollectionConfig(
        id="s1",
        title="S1",
        source_dir="serial",
        url_prefix="/works/s1/",
        current_volume="vol-01",
        latest_strategy="date",
    )
    work = load_serial(cfg, tmp_path, "UTC", now=datetime(2026, 11, 1, tzinfo=timezone.utc))
    assert work.current_volume.slug == "vol-01"
    assert work.current_volume_start.title == "V1C1"
    assert work.latest_chapter.title == "V1 Bonus"


def test_serial_missing_dir_raises(tmp_path: Path) -> None:
    cfg = SerialCollectionConfig(
        id="missing", title="Missing", source_dir="nope", url_prefix="/works/missing/"
    )
    with pytest.raises(FileNotFoundError):
        load_serial(cfg, tmp_path)
