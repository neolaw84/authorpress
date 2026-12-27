"""Tests for site scaffolding (`init_site`, `create_post`, `create_chapter`)."""

from __future__ import annotations

from pathlib import Path

import pytest

from authorpress.audit import audit_site
from authorpress.builders import SiteBuilder
from authorpress.scaffold import create_chapter, create_post, init_site


@pytest.mark.parametrize("preset", ["two-blogs-serial", "single-blog-minisites", "minimal"])
@pytest.mark.parametrize("cdn", ["cloudflare", "aws", "gcp", "bunny"])
def test_init_site_presets_build_and_pass_audit(
    tmp_path: Path, preset: str, cdn: str
) -> None:
    target = tmp_path / f"{preset}-{cdn}"
    init_site(target, preset=preset, cdn=cdn)
    assert (target / "site.yaml").exists()
    assert (target / "content" / "_drafts" / "README.md").exists()
    assert (target / ".github" / "workflows" / "publish.yml").exists()

    # Every starter .md file outside _drafts defaults to publish_status: "draft"
    starter_mds = [
        p for p in (target / "content").rglob("*.md") if "_drafts" not in p.parts
    ]
    assert starter_mds
    for md in starter_mds:
        assert 'publish_status: "draft" # change to "publish" when ready' in md.read_text(
            encoding="utf-8"
        )

    res = SiteBuilder().build(target)
    assert res.published_summary["posts"] == 0
    assert res.published_summary["chapters"] == 0
    assert res.published_summary["minisites"] == 0
    assert len(res.skipped_drafts) == len(starter_mds)
    report = audit_site(res.dist_dir)
    assert report.passed is True


def test_init_existing_and_new_post_chapter_errors(tmp_path: Path) -> None:
    target = tmp_path / "site"
    init_site(target, preset="two-blogs-serial", cdn="gcp")

    with pytest.raises(FileExistsError):
        init_site(target)

    p1 = create_post(target, "articles", "Cold Chain Diagnostics")
    assert p1.exists()
    assert 'publish_status: "draft" # change to "publish" when ready' in p1.read_text(
        encoding="utf-8"
    )
    p2 = create_post(target, "articles", "Published Essay", publish=True)
    assert 'publish_status: "publish"' in p2.read_text(encoding="utf-8")
    with pytest.raises(FileExistsError):
        create_post(target, "articles", "Cold Chain Diagnostics")
    with pytest.raises(ValueError, match="not a configured blog"):
        create_post(target, "main-serial", "Wrong")

    c2 = create_chapter(target, "main-serial", "Second Signal", volume=1)
    assert c2.name == "ch-002.md"
    assert 'publish_status: "draft" # change to "publish" when ready' in c2.read_text(
        encoding="utf-8"
    )
    c3 = create_chapter(target, "main-serial", "Third Signal", volume=1, publish=True)
    assert 'publish_status: "publish"' in c3.read_text(encoding="utf-8")
    c_v2 = create_chapter(target, "main-serial", "Vol Two Open", volume=2)
    assert c_v2.parent.name == "vol-02"
    assert (c_v2.parent / "volume.yaml").exists()
    with pytest.raises(ValueError, match="not a configured serial"):
        create_chapter(target, "articles", "Wrong")
