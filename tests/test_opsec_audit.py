"""Tests for OPSEC, EXIF, denylist, inline CSS, and broken link auditing."""

from __future__ import annotations

from pathlib import Path

from PIL import Image

from authorpress.audit import audit_site


def test_audit_passes_on_clean_dist(tmp_path: Path) -> None:
    dist = tmp_path / "dist"
    (dist / "_ap" / "css").mkdir(parents=True)
    (dist / "_ap" / "css" / "authorpress.css").write_text("body{}", encoding="utf-8")
    (dist / "assets").mkdir()
    Image.new("RGB", (8, 8), color=(0, 0, 0)).save(dist / "assets" / "ok.jpg", format="JPEG")
    (dist / "index.html").write_text(
        '<!DOCTYPE html><html><head><link rel="stylesheet" href="/_ap/css/authorpress.css">'
        '</head><body><img src="/assets/ok.jpg" alt="Clean"></body></html>',
        encoding="utf-8",
    )
    report = audit_site(dist)
    assert report.passed is True
    assert report.errors == []
    assert report.warnings == []


def test_audit_catches_exif_denylist_inline_css_broken_links_and_alt(
    tmp_path: Path, monkeypatch
) -> None:
    dist = tmp_path / "dist"
    dist.mkdir()

    # Image with EXIF
    img = Image.new("RGB", (8, 8), color=(10, 20, 30))
    exif = Image.Exif()
    exif[0x013B] = "SecretRealName"
    img.save(dist / "leaked.jpg", format="JPEG", exif=exif.tobytes())

    # HTML with inline <style>, style="", broken link, missing alt, and denylist leak
    (dist / "index.html").write_text(
        '<html><head><style>body{}</style></head>'
        '<body><p style="color:red">Written by JohnDoeReal</p>'
        '<img src="/leaked.jpg">'
        '<a href="/missing-page/">Broken</a></body></html>',
        encoding="utf-8",
    )

    monkeypatch.setenv("AUTHORPRESS_DENYLIST", "johndoereal")
    report = audit_site(dist, denylist=["SecretRealName"])
    assert report.passed is False
    categories = {f.category for f in report.errors}
    assert {"exif", "denylist", "css", "links"} <= categories
    assert any(w.category == "a11y" for w in report.warnings)


def test_audit_missing_dist_returns_error(tmp_path: Path) -> None:
    report = audit_site(tmp_path / "nonexistent")
    assert report.passed is False
    assert report.errors[0].category == "dist"
