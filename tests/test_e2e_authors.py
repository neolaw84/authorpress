"""End-to-end integration tests for Author A and Author B example fixtures."""

from __future__ import annotations

import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

from bs4 import BeautifulSoup

from authorpress.audit import audit_site
from authorpress.builders import SiteBuilder

EXAMPLES_DIR = Path(__file__).resolve().parent.parent / "examples"


def test_author_a_dual_blog_serial_e2e_and_delta_build(tmp_path: Path) -> None:
    site_dir = tmp_path / "author-a"
    shutil.copytree(EXAMPLES_DIR / "author-a-dual-blog-serial", site_dir)

    changed_json = tmp_path / "changed.json"
    now = datetime(2026, 11, 1, tzinfo=timezone.utc)
    res1 = SiteBuilder().build(site_dir, now=now, emit_changed_urls=changed_json)
    dist = res1.dist_dir

    # Passes OPSEC, EXIF, link integrity, and CSS separation audit with 0 errors
    report = audit_site(dist)
    assert report.passed is True, f"Audit failed: {report.errors}"

    # Two distinct blogs built independently
    assert (dist / "articles" / "index.html").exists()
    assert (dist / "stories" / "index.html").exists()

    # Serial 3 anchors on homepage & serial index; future 2099 chapter gated out
    home_soup = BeautifulSoup((dist / "index.html").read_text(encoding="utf-8"), "html.parser")
    entry_href = home_soup.find("a", attrs={"data-anchor": "entry"})["href"]
    cur_vol_href = home_soup.find("a", attrs={"data-anchor": "current-volume"})["href"]
    latest_href = home_soup.find("a", attrs={"data-anchor": "latest"})["href"]

    assert entry_href == "/works/ashes-of-meridian/vol-01/ch-001/"
    assert cur_vol_href == "/works/ashes-of-meridian/vol-02/ch-001/"
    assert latest_href == "/works/ashes-of-meridian/vol-02/ch-002/"
    assert not (dist / "works" / "ashes-of-meridian" / "vol-02" / "ch-003").exists()

    # Prose, Python in-code, bare-marker terminal accordions, and dossier rendered
    article_html = (
        dist / "articles" / "20261010" / "cold-chain-telemetry" / "index.html"
    ).read_text(encoding="utf-8")
    assert "ap-accordion--thought" in article_html
    assert "ap-code-fold" in article_html
    assert "ap-mermaid" in article_html

    dossier_html = (dist / "works" / "incident-dossier" / "index.html").read_text(encoding="utf-8")
    assert "DECLASSIFIED" in dossier_html
    assert "ap-code-fold" in dossier_html

    # Delta build after publishing a new chapter: existing PNG & unrelated mini-site skipped
    img_dest = dist / "assets" / "images" / "sample.png"
    assert img_dest.exists()
    img_mtime_before = img_dest.stat().st_mtime_ns
    iron_mtime_before = (dist / "works" / "the-iron-archive" / "index.html").stat().st_mtime_ns

    # Append a new published chapter to vol-02
    new_ch = site_dir / "content" / "serials" / "ashes-of-meridian" / "vol-02" / "ch-004.md"
    new_ch.write_text(
        '---\nnumber: 4\ntitle: "Equilibrium"\npublish_date: 2026-10-25\n---\nNew chapter.\n',
        encoding="utf-8",
    )

    res2 = SiteBuilder().build(site_dir, now=now, emit_changed_urls=changed_json)
    assert img_dest.stat().st_mtime_ns == img_mtime_before
    iron_path = dist / "works" / "the-iron-archive" / "index.html"
    assert iron_path.stat().st_mtime_ns == iron_mtime_before
    assert "works/the-iron-archive/index.html" in res2.report.skipped
    assert "assets/images/sample.png" in res2.report.skipped

    delta_payload = json.loads(changed_json.read_text(encoding="utf-8"))
    assert "works/ashes-of-meridian/vol-02/ch-004/index.html" in delta_payload["added"]
    assert "assets/images/sample.png" not in delta_payload["added"]
    assert "assets/images/sample.png" not in delta_payload["modified"]


def test_author_b_single_blog_five_minisites_e2e(tmp_path: Path) -> None:
    site_dir = tmp_path / "author-b"
    shutil.copytree(EXAMPLES_DIR / "author-b-single-blog-five", site_dir)

    res = SiteBuilder().build(site_dir, now=datetime(2026, 11, 1, tzinfo=timezone.utc))
    dist = res.dist_dir
    report = audit_site(dist)
    assert report.passed is True, f"Audit failed: {report.errors}"

    assert (dist / "blog" / "index.html").exists()
    for i in range(1, 6):
        assert (dist / "works" / f"work-0{i}" / "index.html").exists()
    home_soup = BeautifulSoup((dist / "index.html").read_text(encoding="utf-8"), "html.parser")
    assert home_soup.find("aside", id="ap-sidebar") is None
